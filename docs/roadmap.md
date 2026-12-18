# Roadmap

1. [ ] Verify on 25 live product pages (see `docs/testing.md`). Compare counts by hand, save failing markup as test fixtures.
2. [ ] Scope DOM scanning to the product's own video carousels once real container selectors are known.
3. [x] Auto-detect category (from Best Sellers Rank).
4. [x] Persist the video-share choice. Category is guessed per page.
5. [ ] Calibrate the estimate against real earnings reports.
6. [ ] Calibrate the verdict cutoffs from the 25-product sample (replaces the spec's 0-100 score for now).
7. [ ] Dashboard of saved ASINs as an extension page.

Deferred on purpose: request preloading/replay, shared database, order history scanning. Each raises Amazon terms-of-service risk.

8. [x] Read videos without scrolling (carousel peek, per-video JSON).
9. [x] Copy data export for calibration.
10. [ ] Parse customer review videos (needs real markup from a product that has them).
11. [x] Brand (vendor) video IDs, rating and reviews, commission per sale, upper-carousel count, "No video section" verdict.
12. [x] Empty Videos section = open field; no more "Not enough data" once the page is read.
