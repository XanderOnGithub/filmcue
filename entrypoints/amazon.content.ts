import { summarize } from '@/lib/counts';
import { asinFromUrl, parseProduct, parseResponse, parseVideos, type Video } from '@/lib/parser';
import { detectCategory, estimateEarnings, estimateUnits, ONSITE_RATES, verdictFor, type Category } from '@/lib/scoring';
import { remember } from '@/lib/storage';

// Visual rules for this UI are in docs/style-guide.md. Raw values belong in the token block only.
const css = `
:host {
  all: initial;
  --fc-bg: #111418; --fc-surface: #1b2027; --fc-border: #303741;
  --fc-text: #f3f4f6; --fc-text-muted: #a1a9b5; --fc-focus: #7cb7ff;
  --fc-worth: #4ade80; --fc-maybe: #fbbf24; --fc-skip: #f87171;
  --fc-space-1: 4px; --fc-space-2: 8px; --fc-space-3: 12px; --fc-space-4: 16px;
  --fc-radius-s: 8px; --fc-radius-l: 16px;
  --fc-font-s: 11px; --fc-font-m: 13px; --fc-font-l: 28px;
}
.card { position: fixed; right: var(--fc-space-4); bottom: var(--fc-space-4); z-index: 2147483647;
  box-sizing: border-box; width: 272px; max-height: calc(100vh - 2 * var(--fc-space-4)); overflow-y: auto;
  background: var(--fc-bg); color: var(--fc-text); border: 1px solid var(--fc-border);
  border-radius: var(--fc-radius-l); padding: var(--fc-space-3) var(--fc-space-4);
  font: 400 var(--fc-font-m)/1.45 system-ui, sans-serif; box-shadow: 0 8px 28px rgb(0 0 0 / .35); }
header { display: flex; justify-content: space-between; align-items: center; font-weight: 600; }
button { width: 28px; height: 28px; background: var(--fc-surface); border: 1px solid var(--fc-border);
  border-radius: var(--fc-radius-s); color: inherit; cursor: pointer; font: inherit; }
:is(button, select, input, summary):focus-visible { outline: 2px solid var(--fc-focus); outline-offset: 1px; }
.hero { font-size: var(--fc-font-l); line-height: 1.15; font-weight: 600; margin-top: var(--fc-space-2);
  font-variant-numeric: tabular-nums; }
.caption { color: var(--fc-text-muted); font-size: var(--fc-font-s); }
#verdict { margin-top: var(--fc-space-3); font-weight: 600; color: var(--fc-text-muted); }
#verdict[data-v="worth"] { color: var(--fc-worth); }
#verdict[data-v="maybe"] { color: var(--fc-maybe); }
#verdict[data-v="skip"] { color: var(--fc-skip); }
#verdict + .hero { margin-top: var(--fc-space-1); }
.summary { margin-top: var(--fc-space-3); }
details { border-top: 1px solid var(--fc-border); margin-top: var(--fc-space-3); padding-top: var(--fc-space-3); }
summary { cursor: pointer; color: var(--fc-text-muted); }
section { border-top: 1px solid var(--fc-border); margin-top: var(--fc-space-3); padding-top: var(--fc-space-3); }
h2 { margin: 0 0 var(--fc-space-2); color: var(--fc-text-muted); font-size: var(--fc-font-s); font-weight: 600;
  letter-spacing: .06em; text-transform: uppercase; }
dl { display: grid; grid-template-columns: 1fr auto; gap: var(--fc-space-1) var(--fc-space-2); margin: 0; }
dd { margin: 0; text-align: right; font-weight: 600; font-variant-numeric: tabular-nums; }
label { display: block; color: var(--fc-text-muted); font-size: var(--fc-font-s); }
label + label { margin-top: var(--fc-space-2); }
select, input { box-sizing: border-box; width: 100%; height: 32px; margin-top: var(--fc-space-1);
  background: var(--fc-surface); color: var(--fc-text); border: 1px solid var(--fc-border);
  border-radius: var(--fc-radius-s); padding: 0 var(--fc-space-2); font: 400 var(--fc-font-m) system-ui, sans-serif; }
[hidden] { display: none !important; }
`;

const html = `
<div class="card" role="region" aria-label="FilmCue">
  <header><span>FilmCue</span><button id="toggle" type="button" aria-label="Collapse or expand">–</button></header>
  <div id="body">
    <div id="verdict" role="status"></div>
    <div class="hero" id="earnings"></div>
    <div class="caption" id="caption"></div>
    <div class="summary" id="summary"></div>
    <details>
      <summary>Details</summary>
      <section>
        <h2>Influencer videos</h2>
        <dl>
          <dt>This variant</dt><dd id="exact"></dd>
          <dt>Other variants</dt><dd id="sibling"></dd>
          <dt>Variant unknown</dt><dd id="unknownVariant"></dd>
        </dl>
      </section>
      <section>
        <h2>Listing</h2>
        <dl>
          <dt>Seller videos</dt><dd id="seller"></dd>
          <dt>Unclassified videos</dt><dd id="unclassified"></dd>
          <dt>Not loaded yet</dt><dd id="unseen"></dd>
          <dt>Placement</dt><dd id="placement"></dd>
          <dt>Units / month (est.)</dt><dd id="units"></dd>
        </dl>
      </section>
      <section>
        <h2>Assumptions</h2>
        <label>Category (onsite rate)<select id="category"></select></label>
        <label>% of sales driven by video (a guess)<input id="share" type="number" min="0" max="100" step="1"></label>
      </section>
    </details>
  </div>
</div>`;

export default defineContentScript({
  matches: ['https://www.amazon.com/*'],
  runAt: 'document_idle',
  main(ctx) {
    const host = document.createElement('filmcue-card');
    const shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = `<style>${css}</style>${html}`;
    const $ = <T extends HTMLElement = HTMLElement>(id: string) => shadow.getElementById(id) as T;
    const category = $<HTMLSelectElement>('category');
    const share = $<HTMLInputElement>('share');
    for (const name of Object.keys(ONSITE_RATES)) {
      category.add(new Option(`${name} (${+(ONSITE_RATES[name as Category] * 100).toFixed(2)}%)`, name));
    }
    let categoryChosen = false;
    share.value = '10';

    let asin: string | null = null;
    let videos: Video[] = [];

    const render = () => {
      if (!asin) return;
      const p = parseProduct(document, asin);
      const s = summarize(asin, videos, p.videoTotal);
      if (!categoryChosen) category.value = detectCategory(p.category);
      const units = estimateUnits(p.boughtPastMonth, p.bsr);
      const earnings = estimateEarnings({
        units, price: p.price, category: category.value as Category,
        conversionShare: Math.min(100, Math.max(0, Number(share.value) || 0)) / 100,
        competitors: s.competitors, placement: s.placement,
      });
      const verdict = verdictFor(earnings, s.ready);
      $('verdict').dataset.v = verdict;
      $('verdict').textContent = { worth: 'Worth making', maybe: 'Maybe', skip: 'Skip it',
        unknown: s.ready ? 'Not enough data' : 'Scroll to the videos to check' }[verdict];
      $('earnings').textContent = verdict === 'unknown' ? '—' : `~$${Math.round(earnings!)}/mo`;
      $('caption').textContent = verdict === 'unknown' ? '' : 'Rough estimate for one new video';
      $('summary').textContent = [
        `${s.total} ${s.total === 1 ? 'video' : 'videos'}`,
        ...(s.ready ? [`${s.influencer} influencer`, `${s.seller} seller`] : []),
      ].join(' · ');
      for (const k of ['exact', 'unknownVariant', 'sibling', 'seller', 'unclassified', 'unseen'] as const) {
        $(k).textContent = String(s[k]);
      }
      $('placement').textContent = { upper: 'Upper', bottom_only: 'Bottom', none: 'None' }[s.placement];
      $('units').textContent = units === null ? '—' : units.toLocaleString('en-US');
    };

    const add = async (target: string, found: Video[]) => {
      const all = await remember(target, found);
      if (target !== asin || ctx.isInvalid) return; // user navigated while we were saving
      videos = all;
      render();
    };

    const scan = () => {
      const current = asinFromUrl(location.href);
      if (current !== asin) { asin = current; videos = []; categoryChosen = false; }
      if (!asin) { host.remove(); return; }
      if (!host.isConnected) document.body.append(host);
      render();
      void add(asin, parseVideos(document));
    };

    category.addEventListener('change', () => { categoryChosen = true; render(); });
    share.addEventListener('input', render);
    $('toggle').addEventListener('click', () => {
      const body = $('body');
      body.hidden = !body.hidden;
      $('toggle').textContent = body.hidden ? '+' : '–';
    });

    window.addEventListener('message', (e) => {
      if (e.source !== window || e.origin !== location.origin || e.data?.source !== 'filmcue') return;
      const { body, page } = e.data;
      if (typeof body !== 'string' || typeof page !== 'string') return;
      const target = asinFromUrl(page);
      if (target) void add(target, parseResponse(body));
    });

    let timer: number | undefined;
    const schedule = () => {
      if (timer !== undefined) return;
      timer = ctx.setTimeout(() => { timer = undefined; scan(); }, 500);
    };
    const observer = new MutationObserver(schedule);
    observer.observe(document.body, { childList: true, subtree: true });
    ctx.addEventListener(window, 'wxt:locationchange', schedule);
    ctx.onInvalidated(() => { observer.disconnect(); host.remove(); });
    scan();
  },
});
