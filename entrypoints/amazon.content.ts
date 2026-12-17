import { summarize } from '@/lib/counts';
import { asinFromUrl, parseProduct, parseResponse, parseVideos, type Video } from '@/lib/parser';
import { estimateEarnings, estimateUnits, ONSITE_RATES, type Category } from '@/lib/scoring';
import { remember } from '@/lib/storage';

const css = `
:host { all: initial; }
.card { position: fixed; right: 16px; bottom: 16px; z-index: 2147483647; width: 256px;
  background: #111418; color: #f3f4f6; border: 1px solid #2b3038; border-radius: 14px; padding: 12px;
  font: 13px/1.45 system-ui, sans-serif; box-shadow: 0 8px 28px rgb(0 0 0 / .35); }
header { display: flex; justify-content: space-between; align-items: center; font-weight: 600; }
button { background: none; border: 0; color: inherit; cursor: pointer; font: inherit; padding: 2px 6px; }
.big { font-size: 26px; font-weight: 650; margin-top: 6px; }
.muted { color: #9ca3af; font-size: 11px; }
dl { display: grid; grid-template-columns: 1fr auto; gap: 4px; margin: 10px 0; }
dd { margin: 0; text-align: right; font-variant-numeric: tabular-nums; }
label { display: block; margin-top: 8px; font-size: 11px; color: #9ca3af; }
select, input { box-sizing: border-box; width: 100%; margin-top: 3px; background: #1b2027; color: #f3f4f6;
  border: 1px solid #343b45; border-radius: 7px; padding: 5px; font: inherit; }
[hidden] { display: none !important; }
`;

const html = `
<div class="card" role="region" aria-label="FilmCue">
  <header><span>FilmCue</span><button id="toggle" aria-label="Collapse or expand">–</button></header>
  <div id="body">
    <div class="big" id="earnings"></div>
    <div class="muted">rough est. per month, per new video</div>
    <dl>
      <dt>Exact-ASIN influencer videos</dt><dd id="exact"></dd>
      <dt>Influencer, variant unknown</dt><dd id="unknownVariant"></dd>
      <dt>Sibling variant videos</dt><dd id="sibling"></dd>
      <dt>Seller videos</dt><dd id="seller"></dd>
      <dt>Unclassified</dt><dd id="unclassified"></dd>
      <dt>Placement seen</dt><dd id="placement"></dd>
      <dt>Est. units / month</dt><dd id="units"></dd>
    </dl>
    <label>Category (onsite rate)<select id="category"></select></label>
    <label>% of sales driven by video (a guess)<input id="share" type="number" min="0" max="100" step="1"></label>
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
    category.value = 'Other';
    share.value = '10';

    let asin: string | null = null;
    let videos: Video[] = [];

    const render = () => {
      if (!asin) return;
      const s = summarize(asin, videos);
      const p = parseProduct(document, asin);
      const units = estimateUnits(p.boughtPastMonth, p.bsr);
      const earnings = estimateEarnings({
        units, price: p.price, category: category.value as Category,
        conversionShare: Math.min(100, Math.max(0, Number(share.value) || 0)) / 100,
        competitors: s.exact + s.unknownVariant, placement: s.placement,
      });
      $('earnings').textContent = earnings === null ? 'Not enough data' : `$${earnings.toFixed(2)}`;
      for (const k of ['exact', 'unknownVariant', 'sibling', 'seller', 'unclassified'] as const) {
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
      if (current !== asin) { asin = current; videos = []; }
      if (!asin) { host.remove(); return; }
      if (!host.isConnected) document.body.append(host);
      render();
      void add(asin, parseVideos(document));
    };

    category.addEventListener('change', render);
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
