# Architecture

```text
Amazon page
 ├─ DOM ──────────────────────────────► parseVideos()  ─┐
 └─ fetch/XHR ─► sniffer (MAIN world)                   │
                  └─ postMessage ─────► parseResponse() ┤
                                                        ▼
                                remember() → chrome.storage.local["videos:<ASIN>"]
                                                        ▼
                                summarize() → estimateEarnings() → card
```

## Data shape
`Video = { id, creatorType, sourceAsin, placement }`, deduped by `id` within an ASIN. Merges never replace a known value with `Unknown`/`null`, and placement only upgrades.

## Formula
```
units    = boughtPastMonth * 1.15, else clamp(round(120000 / BSR^0.72), 10, 25000)
pool     = units * price * videoShare * onsiteRate
earnings = pool / (1 + competitors^0.9) * placementMultiplier
```
- `competitors` = all influencer videos seen, including sibling variants. They don't share commission, but they compete for the same viewers.
- Placement multiplier: upper 1.25, bottom 0.90, none 0.85.
- Constants come from the original spec and are **uncalibrated**.

## Where videos live (checked on live pages 2026-12-17, logged out)
- Carousel: `[data-aci-content-id]` elements with `data-creator-type` and `data-product-asin`. `data-video-ref-id` is usually a different ID.
- Image block: inline script JSON with `"groupType":"IB_G1"` (seller) or `IB_G2` (influencer). Some videos appear only here.

## Known weak spots
- The `IB_G2` / upper path is covered by a unit test from the spec's description; confirm it on a live page that has one.
- The sniffer filters URLs by `relatedvideos|countandstatus|vse`; Amazon may use other endpoints.
- A response is attributed to the ASIN in the page URL. It could contain other products' videos (cross-carousel bleed). JSON-only IDs show as Unclassified and don't affect earnings.
- The DOM scan reads the whole page, so videos from recommendation carousels may be counted.
- "Bought in past month" may include several variants and overstate same-ASIN demand.
- US only (`www.amazon.com`, USD).
