# FilmCue

Chrome extension that shows video competition and a rough earnings estimate on Amazon.com product pages, for Amazon Influencers. Everything stays in your browser.

## Install
1. `npm install`
2. `npm run build`
3. Open `chrome://extensions` and turn on **Developer mode**
4. **Load unpacked** → select `.output/chrome-mv3`
5. Open any `amazon.com/dp/...` page. The card appears bottom right.

## Use
- Counts are cumulative: videos seen on earlier visits or loaded as you scroll are remembered per ASIN.
- Pick the category to apply the right onsite rate, and adjust the video-sales %. Both reset on page load.

## Develop
`npm run dev` to work on it, `npm run check` to verify. AI agents: start with [AGENTS.md](AGENTS.md).

## Status
v0.1. Tested against mock pages built from the spec's selectors. **Not yet verified on live Amazon pages.** Amazon's terms restrict data extraction tools; see [docs/amazon-research.md](docs/amazon-research.md).
