# Testing on live products

Goal: check the card on ~25 products and record your own call on each, so the verdict cutoffs can be set from data.

## Steps
1. Build and load the extension (`npm run build`, then load `.output/chrome-mv3` in `chrome://extensions`). After loading or updating it, refresh any open Amazon tab.
2. Open a product page (`amazon.com/dp/...`). Wait about 2 seconds. The page may jump down and back once; that is the video carousel loading.
3. Note the card: verdict, number, counts. "No video section" means the page has no carousel for your video to appear in. Open **Details** if something looks wrong.
4. Check the count by hand: the number on Amazon's "N VIDEOS" label should equal the card's **Videos**.
5. When done with all products: click the FilmCue toolbar icon > **Copy all** (or **Details > Test data** on the card), paste into a spreadsheet.
6. Fill `your_call` with `make` / `maybe` / `skip`: would you make a video on this product? Use `notes` for anything odd.

## Pick products on purpose
Mix them. From Best Sellers for five categories, take the product at rank ~5, ~40 and ~150, plus a few you know have many creator videos and a few with none.

## Report back
- Pasted rows.
- Any product where the card looks wrong (counts off, no card, `Reading the page…` that never ends, a `Maybe` with "No dollar estimate"). Save the page (Ctrl+S) for those.
- A product with **review videos** (customer videos in the reviews), saved page or link, so they can be parsed.
