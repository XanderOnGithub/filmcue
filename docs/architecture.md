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
`Video = { id, creatorType, sourceAsin, placement, creator?, age?, tagged?, seconds? }`, deduped by `id` within an ASIN. Merges never replace a known value with `Unknown`/`null`, and placement only upgrades.

## Formula
```
units    = boughtPastMonth * 1.15, else clamp(round(120000 / BSR^0.72), 10, 25000)
pool     = units * price * videoShare * onsiteRate
earnings = pool / (1 + competitors^0.9) * placementMultiplier
```
- `competitors` = all influencer videos seen (including sibling variants) + unclassified videos + `unseen`.
- `unseen` = Amazon's `totalVideoCount` minus videos found, floored at 0.
- Crowded rule: `CROWDED_AT = 8` competing videos forces "Skip it", whatever the estimate. One owner data point so far (`docs/calibration.tsv`).
- Verdict: `>= $30` Worth making, `>= $10` Maybe, below that Skip it. A verdict shows once Amazon's total is known, any video was found, or the page has been settled for 1.5 s. Before that the card says "Reading the page…". Cutoffs are in `THRESHOLDS`, uncalibrated.
- Category is guessed from the Best Sellers Rank category (`detectCategory`) and can be overridden.
- Placement multiplier: upper 1.25, bottom 0.90, none 0.85.
- Constants come from the original spec and are **uncalibrated**.

## Where videos live (checked on live pages 2026-12-17, logged out)
- Carousel: `[data-aci-content-id]` elements with `data-creator-type` and `data-product-asin`. `data-video-ref-id` is usually a different ID.
- Per-video JSON: a state block with `"videoDataList"` (creator type, public name, upload date `videoAge`, duration, tagged `relatedProductsAsins`). It appears only after the carousel loads.
- Video ID kinds: `amzn1.vse.video.*` (creator), `amzn1.ive.seller.video.*` (seller), `amzn1.ive.vendor.video.*` (brand, treated as seller).
- Image block: inline script JSON with `"groupType":"IB_G1"` (seller) or `IB_G2` (influencer). Some videos appear only here.

## Empty Videos section ("open field")
Some products have the Videos section but no videos: Amazon prints "Help others learn more about this product by uploading a video!" with an Upload button (`[data-elementid="vse-vw-dp-empty-view"]`, real markup from B0HN7K5QDW, a test fixture). `hasEmptyVideoSection()` detects it. That is not the same as no section: the page is ready at once, competitors are 0, placement is `upper` (the first video takes the upper slot), and the dollar bar drops to `OPEN_FIELD` ($10 worth, $3 maybe, uncalibrated). Caption: "No videos yet: yours would be the first."

## Missing price or sales
`verdictFor` returns `unknown` only while the page is still loading ("Reading the page…"). Once read, a missing price or sales signal gives `maybe` with the caption "No dollar estimate: couldn't find a price / any sales signal." (a crowded listing is still `skip`). The saved row has blank `price` or `est_units`, which shows what was missing.

## Pages with no video section
Some pages (checked: Beats Solo 4, a brand page; Amazon device pages such as Echo Spot, reported by the owner) have no related-videos carousel, so an influencer video has nowhere to appear. `hasVideoCarousel()` looks for `#vse-placeholder-related-videos`, `#vftphero-vse-related-videos` or carousel cards. When the page has settled and none exist, the verdict is `novideo` ("No video section") and no estimate is shown. The saved row still records `has_video_section = false`. If a normal product page shows this wrongly, save the page (Ctrl+S) and add it as a fixture.

## Loading the carousel without scrolling
Amazon loads the carousel when `#vse-placeholder-related-videos` (about 7,500px down the page) scrolls into view. `peek()` in `amazon.content.ts` scrolls it into view once per product, waits up to 2.5 s for `[data-aci-content-id]` to appear, then restores the scroll position. The page makes its own request, so rule 1 holds: the extension sends none. Before the carousel loads, Amazon's `totalVideoCount` still counts the rest as competition, and the card shows `N+` on the influencer and seller counts.

## Toolbar popup
Clicking the toolbar icon opens `entrypoints/popup`. It asks the content script on the active tab for `{filmcue:'status'}` (no `tabs` permission needed; an error means "not an Amazon page") and can send `{filmcue:'show'}` to bring back a closed card. It also holds the Copy all / Clear test-data buttons. Amazon tabs opened before the extension was installed or updated have no content script until refreshed.

## Test data export
Each product with a verdict is saved as one row in `chrome.storage.local["rows"]` (last view wins). **Details > Test data > Copy all** copies a header plus every row as tab-separated text, with empty `your_call` and `notes` columns for hand entry. **Clear** deletes the rows. Local only, nothing is uploaded.

## Known weak spots
- The `IB_G2` / upper path is covered by a unit test from the spec's description; confirm it on a live page that has one.
- The sniffer filters URLs by `relatedvideos|countandstatus|vse`; Amazon may use other endpoints.
- A response is attributed to the ASIN in the page URL. It could contain other products' videos (cross-carousel bleed). JSON-only IDs show as Unclassified and count as competition.
- The DOM scan reads the whole page, so videos from recommendation carousels may be counted.
- "Bought in past month" may include several variants and overstate same-ASIN demand.
- Customer review videos are not parsed.
- Best Sellers Rank is missing on some pages (Beats Solo 4 had none in its details table). The category then falls back to `Other` (1%) and units come from "bought in past month" only.
- The "of 5" upper-carousel cap comes from Helium 10's documentation, not from Amazon.
- US only (`www.amazon.com`, USD).
