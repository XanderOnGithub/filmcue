# Technical Specification: FilmCue (Influencer Scout)
**Version:** 1.0  
**Target Stack:** WXT Chrome Extension (MV3, TypeScript) · Next.js App Router (Vercel) · Supabase (Postgres + Auth + Edge Functions)  
**Primary Goal:** Give Amazon Influencers a fast, reliable opportunity score for any ASIN by combining **all discoverable videos** (via proactive preloading + network interception + cumulative DB tracking) with real demand, placement tier, and commission math.

---

## 1. Architecture Overview

Instead of a single fragile DOM scraper that only sees the 5–10 thumbnails currently mounted on screen, FilmCue is split into three cooperating layers:

```text
┌─────────────────────────────────────────────────────────────────────────┐
│                    Chrome Extension (MV3 / WXT)                         │
│                                                                         │
│  ┌─────────────────────┐   ┌─────────────────────┐   ┌───────────────┐  │
│  │  MAIN-World Sniffer │   │  Content Script     │   │  Background   │  │
│  │  (inject.main.ts)   │──▶│  (amazon.content.ts)│──▶│  Service      │  │
│  │  Intercepts fetch/  │   │  DOM + Shadow Card  │   │  Worker       │  │
│  │  XHR & video JSON   │   │  + Preload Runner   │   │  (Sync Queue) │  │
│  └─────────────────────┘   └─────────────────────┘   └───────┬───────┘  │
└──────────────────────────────────────────────────────────────┼──────────┘
                                                               │ HTTPS
                                                               ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                  Backend & Dashboard (Next.js + Supabase)               │
│                                                                         │
│  ┌─────────────────────┐   ┌─────────────────────┐   ┌───────────────┐  │
│  │  Ingestion API      │──▶│  Supabase Postgres  │──▶│  Web App UI   │  │
│  │  /api/v1/ingest     │   │  (ASINs + Unique    │   │  (Compare,    │  │
│  │  Deduplicates IDs   │   │   Video Registry)   │   │   Order Scan) │  │
│  └─────────────────────┘   └─────────────────────┘   └───────────────┘  │
└─────────────────────────────────────────────────────────────────────────┘
```

---

## 2. The "Full Video Count" Strategy (Preload + Intercept + Registry)

Because Amazon only mounts a small initial batch in the visible carousel (`IB_G1` / `IB_G2` in the product HTML), FilmCue uses a **4-stage acquisition pipeline** to capture every video ID Amazon exposes for an ASIN—without making the user manually click around:

### Stage A: Passive Network Interception (Zero Extra Requests)
A tiny script injected in the page's `MAIN` world wraps `window.fetch` and `XMLHttpRequest.prototype.open/send`. Whenever Amazon naturally fetches any of these endpoints on load or interaction, it clones the response and posts it to the content script via `window.postMessage`:
* `relatedvideos`
* `countandstatus`
* Any VSE carousel/pagination endpoint returning `amzn1.vse.video.*` or `amzn1.ive.seller.video.*` IDs.

### Stage B: Silent Background Preload (The "Preload" You Asked For)
When the user lands on a `/dp/ASIN` page, the extension doesn't wait for them to scroll down or open the modal:
1. It parses the inline `<script type="a-state">` JSON and `data-csa-c-content-id` attributes already in the HTML immediately (`t = 0ms`).
2. Using the captured request URL/parameters from Amazon's own page load (or triggering a hidden same-origin `fetch()` to the `relatedvideos` / carousel fragment endpoint), it **silently preloads** the video feed in the background with `credentials: 'include'`.
3. If the response includes a pagination cursor or `nextPage` token, a bounded loop (e.g., max 5 pages with a 250ms jitter delay) fetches remaining pages and stops as soon as no new `video_ref_id` values are returned.

### Stage C: Structured DOM Extraction (Exact Creator Type)
On the loaded HTML/modal, extraction keys strictly off Amazon's own canonical attributes instead of brittle text slicing:
* **Unique ID:** `data-aci-content-id` or `data-video-ref-id` (e.g., `amzn1.vse.video.0e8af968...` / `amzn1.ive.seller.video.0b7e0552...`)
* **Creator Type:** `data-creator-type` (`"Influencer"` vs `"Seller"`), falling back to `.segment-title-G2` (`Influencer`) / `.segment-title-G1` (`Seller`).
* **Placement Tier:** Whether the video appears in the upper image block (`vse-ib-rvs` / `IB_G2`), bottom-only carousel, or nowhere.
* **Variant Awareness:** Tracks `data-product-asin` alongside the page `ASIN` so you can distinguish **exact-ASIN videos** from **sibling/variation videos**.

### Stage D: Cumulative Video Registry (Backend Truth Floor)
Every scan sends the discovered array of `{ video_ref_id, creator_type, product_asin, placement_tier }` to Supabase. Because Postgres stores a unique `(asin, video_ref_id)` table:
* **Amazon rotates carousels:** If scan 1 sees 5 influencer videos and scan 2 sees 5 different ones, your true stored count automatically becomes **10** (never resetting to 5).
* **Shared intelligence:** Every user/tab scanning that ASIN enriches the same cumulative registry, building an accurate "known total videos" floor over time.

---

## 3. Data Model (Supabase / Postgres)

```sql
-- Core product snapshot
create table products (
  asin text primary key,
  title text not null,
  category text not null default 'Default',
  price_cents integer,
  bsr integer,
  bought_past_month integer,
  placement_tier text check (placement_tier in ('upper', 'bottom_only', 'none')) default 'none',
  last_scanned_at timestamptz not null default now()
);

-- Deduplicated registry of every video ever observed for an ASIN
create table product_videos (
  asin text references products(asin) on delete cascade,
  video_ref_id text not null,
  creator_type text check (creator_type in ('Influencer', 'Seller', 'Unknown')) not null,
  source_asin text,              -- data-product-asin (catches variation bleed)
  creator_name text,             -- data-vendor-name
  duration_seconds integer,
  placement_tier text,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  primary key (asin, video_ref_id)
);

-- Fast read view for extension & dashboard
create view product_video_counts as
select
  asin,
  count(*) filter (where creator_type = 'Influencer') as influencer_video_count,
  count(*) filter (where creator_type = 'Seller') as seller_video_count,
  count(*) filter (where creator_type = 'Influencer' and source_asin = asin) as exact_asin_influencer_count
from product_videos
group by asin;
```

---

## 4. Scoring Engine (Shared TypeScript Package)

Centralize scoring in `packages/scoring/src/index.ts` so the extension and Next.js dashboard always produce identical numbers.

| Metric | Formula / Logic |
| :--- | :--- |
| **Est. Monthly Units** | `boughtPastMonth * 1.15` (if shown), else `clamp(round(120000 / BSR^0.72), 10, 25000)` |
| **Video Revenue Pool** | `estMonthlyUnits * price * videoConversionShare(0.10) * categoryCommissionRate` |
| **Competition Divisor** | `1 + Math.pow(influencerVideoCount, 0.9)` *(smoothly penalizes crowded listings)* |
| **Placement Multiplier** | `upper`: `1.25x` · `bottom_only`: `0.90x` · `none`: `0.85x` |
| **Est. Video Share** | `(videoPool / competitionDivisor) * placementMultiplier` |
| **Opportunity Score (0–100)** | `clamp(round(estMonthlyEarnings * 1.4 + competitionBonus + tierBonus), 0, 100)` |

---

## 5. API Contract

### `POST /api/v1/ingest`
Called by the extension background worker (debounced once per ASIN per page view).

**Request Body:**
```json
{
  "asin": "B0HJH8LN7P",
  "title": "Wireless Gaming Headset for PS5, PS4, PC",
  "priceCents": 3999,
  "category": "Electronics",
  "bsr": null,
  "boughtPastMonth": 5000,
  "placementTier": "upper",
  "videos": [
    {
      "videoRefId": "amzn1.vse.video.0e8af96858d9451faa7d4785cfa56bcb",
      "creatorType": "Influencer",
      "sourceAsin": "B0HGDJBM7D",
      "creatorName": "Suzette and Jacob",
      "durationSeconds": 110,
      "placementTier": "upper"
    }
  ]
}
```

**Response (`200 OK`):**
```json
{
  "asin": "B0HJH8LN7P",
  "knownInfluencerCount": 14,
  "knownSellerCount": 2,
  "exactAsinInfluencerCount": 4,
  "estMonthlyEarnings": 42.15,
  "opportunityScore": 67,
  "dataConfidence": "high"
}
```

---

## 6. Monorepo File Structure

```text
filmcue/
├── apps/
│   ├── extension/                  # WXT (Chrome MV3)
│   │   ├── entrypoints/
│   │   │   ├── background.ts       # Batched API sync + rate limiting
│   │   │   ├── main-sniffer.ts     # MAIN-world fetch/XHR interceptor
│   │   │   ├── amazon.content.ts   # Shadow UI + DOM parser + preload runner
│   │   │   └── popup/              # Quick login, settings, recent scans
│   │   └── lib/
│   │       ├── parser.ts           # a-state, data-aci-content-id, creator-type
│   │       └── preloader.ts        # Silent bounded pagination runner
│   └── web/                        # Next.js App Router (Vercel)
│       └── src/app/
│           ├── api/v1/ingest/route.ts
│           └── dashboard/          # Saved ASINs, filters, Order History view
└── packages/
    ├── scoring/                    # Pure TS formulas + unit tests
    └── types/                      # Shared Zod schemas & TS interfaces
```

---

## 7. Phased Implementation Roadmap

1. **Slice 1 — Parser & Sniffer Refactor (Extension only):** Replace loose DOM selectors with `data-aci-content-id` + `data-creator-type` + `main-sniffer.ts` passive capture. Verify 0 cross-carousel bleed on `B0HJH8LN7P`.
2. **Slice 2 — Silent Preloader:** Replay Amazon's captured `relatedvideos` request URL/headers in `preloader.ts` with a bounded pagination loop and abort controller (cancels cleanly on SPA navigation).
3. **Slice 3 — Supabase Registry & Ingest API:** Deploy the 2 tables + view in Supabase and `/api/v1/ingest` on Next.js. Switch the extension floating card to display the **cumulative known count** (`14 known · 5 on page`).
4. **Slice 4 — Order History Scanner & Dashboard:** Scan past Amazon orders to auto-enqueue ASINs into `products` and surface the highest-scoring items you already own.