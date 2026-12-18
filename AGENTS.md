# AGENTS.md

Instructions for AI coding agents working on FilmCue.

## What this is
A Chrome MV3 extension (WXT + TypeScript) that counts videos on an Amazon product page and estimates monthly onsite commission for a new Amazon Influencer video. Local only: no backend, no accounts, no analytics.

## Commands
- `npm install` — install and generate WXT types
- `npm run dev` — dev build with reload
- `npm run check` — typecheck, tests, production build. **Run before calling any change done.**
- `npm run zip` — distributable zip

## Where things live
| Change | File |
|---|---|
| Amazon selectors, ID extraction, price/BSR parsing | `lib/parser.ts` |
| Commission rates, earnings formula | `lib/scoring.ts` |
| Exact / sibling / unknown counting | `lib/counts.ts` |
| Saved video registry | `lib/storage.ts` |
| Floating card UI, page lifecycle | `entrypoints/amazon.content.ts` |
| Passive fetch/XHR listener | `entrypoints/sniffer.content.ts` |
| Permissions, manifest | `wxt.config.ts` |

## Rules
1. **Never make requests to Amazon.** The sniffer only reads responses the page already requested. No preloading, crawling or replaying requests. Scrolling the page's own video placeholder into view (`peek()`) is allowed because the page makes that request itself.
2. **Data stays in `chrome.storage.local`.** No uploading or sharing scraped data.
3. **Don't add permissions or host matches** without asking the owner.
4. **Use onsite commission rates**, not standard Associates rates. See `docs/amazon-research.md`.
5. **Keep exact-ASIN and sibling-variant videos separate in the data and UI.** Only same-variant purchases pay, but all influencer videos on the page count as competition.
6. **Treat page and `postMessage` data as untrusted.** Render with `textContent`, never interpolate it into HTML.
7. **Don't invent Amazon selectors.** If one needs to change, get real markup from the owner and add it as a test case.
8. Keep `lib/scoring.ts` and `lib/counts.ts` free of DOM and browser APIs.

## Before editing
- Data flow and known weak spots: `docs/architecture.md`
- UI changes: `docs/style-guide.md`
- What's next: `docs/roadmap.md`
- `docs/original-spec.md` is history. Where it conflicts with this file, this file wins.
