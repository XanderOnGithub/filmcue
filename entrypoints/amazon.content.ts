import { summarize } from '@/lib/counts';
import { browser } from 'wxt/browser';
import { asinFromUrl, hasEmptyVideoSection, hasVideoCarousel, parseProduct, parseResponse, parseVideos, type Video } from '@/lib/parser';
import { commissionPerSale, detectCategory, isCrowded, estimateEarnings, estimateUnits, ONSITE_RATES, verdictFor, type Category } from '@/lib/scoring';
import { toTsv, type Row } from '@/lib/export';
import { clearRows, loadRows, loadShare, remember, saveRow, saveShare } from '@/lib/storage';

// Visual rules for this UI are in docs/style-guide.md. Raw values belong in the token block only.
const css = `
:host {
  all: initial;
  --fc-bg: #ffffff; --fc-surface: #f3f4f6; --fc-border: #e1e4e8;
  --fc-text: #14171c; --fc-text-muted: #596270; --fc-accent: #2563eb; --fc-focus: #2563eb;
  --fc-worth: #15803d; --fc-on-worth: #ffffff; --fc-maybe: #fbbf24; --fc-on-maybe: #1f1300;
  --fc-skip: #dc2626; --fc-on-skip: #ffffff; --fc-neutral: #e5e7eb; --fc-on-neutral: #14171c;
  --fc-shadow: 0 8px 28px rgb(20 23 28 / .14);
  --fc-space-1: 4px; --fc-space-2: 8px; --fc-space-3: 12px; --fc-space-4: 16px; --fc-space-5: 20px;
  --fc-radius-s: 8px; --fc-radius-l: 16px; --fc-radius-pill: 999px;
  --fc-font-s: 11px; --fc-font-m: 13px; --fc-font-pill: 12px; --fc-font-stat: 20px; --fc-font-l: 28px;
}
@media (prefers-color-scheme: dark) {
  :host {
    --fc-bg: #111418; --fc-surface: #1b2027; --fc-border: #303741;
    --fc-text: #f3f4f6; --fc-text-muted: #a1a9b5; --fc-accent: #7cb7ff; --fc-focus: #7cb7ff;
    --fc-worth: #4ade80; --fc-on-worth: #0b1f10; --fc-maybe: #fbbf24; --fc-on-maybe: #1f1300;
    --fc-skip: #f87171; --fc-on-skip: #2a0a0a; --fc-neutral: #303741; --fc-on-neutral: #f3f4f6;
    --fc-shadow: 0 8px 28px rgb(0 0 0 / .45);
  }
}
.card { position: fixed; right: var(--fc-space-4); bottom: var(--fc-space-4); z-index: 2147483647;
  box-sizing: border-box; width: 272px; max-height: calc(100vh - 2 * var(--fc-space-4)); overflow-y: auto;
  background: var(--fc-bg); color: var(--fc-text); border: 1px solid var(--fc-border);
  border-radius: var(--fc-radius-l); padding: var(--fc-space-3) var(--fc-space-4);
  font: 400 var(--fc-font-m)/1.45 'Inter', system-ui, sans-serif; box-shadow: var(--fc-shadow); }
.brand { display: flex; align-items: center; gap: var(--fc-space-2); }
header { display: flex; justify-content: space-between; align-items: center; font-weight: 600; }
#close { width: 28px; height: 28px; margin-right: calc(-1 * var(--fc-space-2)); padding: 0; background: none; border: 0;
  color: var(--fc-text-muted); cursor: pointer; display: flex; align-items: center; justify-content: center; }
#close:hover { color: var(--fc-text); }
.btn { width: auto; height: 32px; padding: 0 var(--fc-space-3); background: var(--fc-surface); color: var(--fc-text);
  border: 1px solid var(--fc-border); border-radius: var(--fc-radius-s); cursor: pointer; font: 600 var(--fc-font-m) 'Inter', system-ui, sans-serif; }
.row { display: flex; gap: var(--fc-space-2); margin-top: var(--fc-space-2); }
:is(button, select, input, summary):focus-visible { outline: 2px solid var(--fc-focus); outline-offset: 1px; border-radius: var(--fc-radius-s); }
#verdict { display: inline-block; margin-top: var(--fc-space-4); padding: var(--fc-space-1) var(--fc-space-3);
  border-radius: var(--fc-radius-pill); font-size: var(--fc-font-pill); line-height: 1.4; font-weight: 600;
  background: var(--fc-neutral); color: var(--fc-on-neutral); }
#verdict[data-v="worth"] { background: var(--fc-worth); color: var(--fc-on-worth); }
#verdict[data-v="maybe"] { background: var(--fc-maybe); color: var(--fc-on-maybe); }
#verdict[data-v="skip"] { background: var(--fc-skip); color: var(--fc-on-skip); }
.hero { font-size: var(--fc-font-l); line-height: 1.15; font-weight: 600; margin-top: var(--fc-space-4);
  font-variant-numeric: tabular-nums; }
.caption { color: var(--fc-text-muted); font-size: var(--fc-font-s); margin-top: var(--fc-space-2); min-height: 16px; }
.stats { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--fc-space-2); margin-top: var(--fc-space-5); }
.stat b { display: block; font-size: var(--fc-font-stat); line-height: 1.2; font-weight: 600; font-variant-numeric: tabular-nums; }
.stat span { color: var(--fc-text-muted); font-size: var(--fc-font-s); }
details { border-top: 1px solid var(--fc-border); margin-top: var(--fc-space-4); padding-top: var(--fc-space-2); }
summary { cursor: pointer; color: var(--fc-text-muted); padding: var(--fc-space-1) 0; }
section { border-top: 1px solid var(--fc-border); margin-top: var(--fc-space-3); padding-top: var(--fc-space-3); }
h2 { margin: 0 0 var(--fc-space-2); color: var(--fc-text-muted); font-size: var(--fc-font-s); font-weight: 600;
  letter-spacing: .06em; text-transform: uppercase; }
dl { display: grid; grid-template-columns: 1fr auto; gap: var(--fc-space-1) var(--fc-space-2); margin: 0; }
dd { margin: 0; text-align: right; font-weight: 600; font-variant-numeric: tabular-nums; }
label { display: block; color: var(--fc-text-muted); font-size: var(--fc-font-s); }
label + label { margin-top: var(--fc-space-2); }
select, input { box-sizing: border-box; width: 100%; height: 32px; margin-top: var(--fc-space-1);
  background: var(--fc-surface); color: var(--fc-text); border: 1px solid var(--fc-border);
  border-radius: var(--fc-radius-s); padding: 0 var(--fc-space-2); font: 400 var(--fc-font-m) 'Inter', system-ui, sans-serif; }
[hidden] { display: none !important; }
`;

const html = `
<div class="card" role="region" aria-label="FilmCue">
  <header>
    <span class="brand"><svg width="16" height="16" viewBox="0 0 128 128" aria-hidden="true"><rect width="128" height="128" rx="28" fill="#2563eb"/><path d="M51 41L93 64L51 87Z" fill="#fff" stroke="#fff" stroke-width="8" stroke-linejoin="round"/></svg>FilmCue</span>
    <button id="close" type="button" aria-label="Close FilmCue"><svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg></button>
  </header>
  <div id="verdict" role="status"></div>
  <div class="hero" id="earnings"></div>
  <div class="caption" id="caption"></div>
  <div class="stats">
    <div class="stat"><b id="sTotal"></b><span>Videos</span></div>
    <div class="stat"><b id="sInfluencer"></b><span>Influencer</span></div>
    <div class="stat"><b id="sSeller"></b><span>Seller</span></div>
  </div>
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
        <dt>Upper carousel (of 5)</dt><dd id="upper"></dd>
        <dt>Placement</dt><dd id="placement"></dd>
        <dt>Rating</dt><dd id="rating"></dd>
        <dt>Units / month (est.)</dt><dd id="units"></dd>
        <dt>Commission / sale</dt><dd id="commission"></dd>
      </dl>
    </section>
    <section>
      <h2>Assumptions</h2>
      <label>Category (onsite rate)<select id="category"></select></label>
      <label>% of sales driven by video (a guess)<input id="share" type="number" min="0" max="100" step="1"></label>
    </section>
    <section>
      <h2>Test data</h2>
      <div class="caption" id="saved" style="margin-top: 0"></div>
      <div class="row"><button class="btn" id="copy" type="button">Copy all</button><button class="btn" id="clear" type="button">Clear</button></div>
    </section>
  </details>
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
    void loadShare().then((v) => { if (v !== null) { share.value = String(v); render(); } });

    let asin: string | null = null;
    let since = Date.now(); // when this product was first seen
    let dismissed: string | null = null; // ASIN whose card the user closed
    let videos: Video[] = [];

    const render = () => {
      if (!asin) return;
      const p = parseProduct(document, asin);
      const settled = document.readyState === 'complete' && Date.now() - since > 1500;
      const emptySection = hasEmptyVideoSection(document);
      const s = summarize(asin, videos, p.videoTotal, settled, emptySection);
      if (!categoryChosen) category.value = detectCategory(p.category);
      const units = estimateUnits(p.boughtPastMonth, p.bsr);
      const earnings = estimateEarnings({
        units, price: p.price, category: category.value as Category,
        conversionShare: Math.min(100, Math.max(0, Number(share.value) || 0)) / 100,
        competitors: s.competitors, placement: s.placement,
      });
      const hasCarousel = emptySection || hasVideoCarousel(document) || videos.some((v) => v.creator !== undefined);
      const openField = emptySection && s.total === 0;
      const verdict = verdictFor(earnings, s.ready, hasCarousel, s.competitors, openField);
      $('verdict').dataset.v = verdict;
      $('verdict').textContent = { worth: 'Worth making', maybe: 'Maybe', skip: 'Skip it',
        unknown: 'Reading the page…', novideo: 'No video section' }[verdict];
      const noEstimate = verdict === 'unknown' || verdict === 'novideo' || earnings === null;
      $('earnings').textContent = noEstimate ? '—' : `~$${Math.round(earnings)}/mo`;
      const missing = [p.price === null ? 'a price' : '', units === null ? 'any sales signal' : ''].filter(Boolean).join(' or ');
      $('caption').textContent =
        verdict === 'novideo' ? 'This page has no Videos section to appear in.'
        : verdict === 'unknown' ? ''
        : isCrowded(s.competitors) ? `Crowded: ${s.competitors} videos already compete.`
        : earnings === null ? `No dollar estimate: couldn't find ${missing}.`
        : openField ? (verdict === 'skip' ? 'No videos yet, but sales look too low.' : "No videos yet: yours would be the first.")
        : 'Rough estimate for one new video';
      $('sTotal').textContent = String(s.total);
      // "5+" while Amazon says more videos exist than we have identified.
      const more = s.unseen > 0 ? '+' : '';
      $('sInfluencer').textContent = s.ready ? `${s.influencer}${more}` : '—';
      $('sSeller').textContent = s.ready ? `${s.seller}${more}` : '—';
      for (const k of ['exact', 'unknownVariant', 'sibling', 'seller', 'unclassified', 'unseen'] as const) {
        $(k).textContent = String(s[k]);
      }
      $('placement').textContent = { upper: 'Upper', bottom_only: 'Bottom', none: 'None' }[s.placement];
      $('units').textContent = units === null ? '—' : units.toLocaleString('en-US');
      $('upper').textContent = String(s.upperInfluencer);
      $('rating').textContent = p.rating === null ? '—' : `${p.rating}${p.reviews === null ? '' : ` (${p.reviews.toLocaleString('en-US')})`}`;
      const perSale = commissionPerSale(p.price, category.value as Category);
      $('commission').textContent = perSale === null ? '—' : `$${perSale.toFixed(2)}`;
      if (s.ready && verdict !== 'unknown') {
        const row: Row = {
          asin, title: (document.getElementById('productTitle')?.textContent ?? '').trim().slice(0, 80),
          category: category.value, price: p.price, bsr: p.bsr, bought: p.boughtPastMonth, units,
          videos: s.total, influencer: s.influencer, seller: s.seller, exact: s.exact, sibling: s.sibling,
          notLoaded: s.unseen, creators: s.creators, newest: s.newest ?? '', placement: s.placement, upperInfluencer: s.upperInfluencer, hasVideoSection: hasCarousel,
          rating: p.rating, reviews: p.reviews, commissionPerSale: perSale,
          earnings: earnings === null ? null : Math.round(earnings * 100) / 100, verdict,
          captured: new Date().toLocaleDateString('en-CA'),
        };
        void saveRow(row).then(refreshSaved);
      }
    };

    const refreshSaved = async () => {
      const n = (await loadRows()).length;
      $('saved').textContent = `${n} ${n === 1 ? 'product' : 'products'} saved on this computer`;
    };

    const add = async (target: string, found: Video[]) => {
      const all = await remember(target, found);
      if (target !== asin || ctx.isInvalid) return; // user navigated while we were saving
      videos = all;
      render();
    };

    // Amazon loads the video carousel only when its placeholder scrolls into view. Briefly bring it into
    // view so the page loads it itself (we make no requests), then put the scroll position back.
    let peeked: string | null = null;
    const peek = async () => {
      if (!asin || peeked === asin) return;
      const placeholder = document.querySelector('#vse-placeholder-related-videos');
      if (!placeholder || document.querySelector('[data-aci-content-id]')) return;
      const target = asin;
      peeked = target;
      const { scrollX: x, scrollY: y } = window;
      placeholder.scrollIntoView({ block: 'center', behavior: 'instant' });
      await new Promise<void>((done) => {
        const timeout = setTimeout(done, 2500);
        const watch = new MutationObserver(() => {
          if (!document.querySelector('[data-aci-content-id]')) return;
          clearTimeout(timeout); watch.disconnect(); setTimeout(done, 200);
        });
        watch.observe(document.body, { childList: true, subtree: true });
      });
      if (!ctx.isInvalid && asin === target) window.scrollTo(x, y);
    };

    const scan = () => {
      const current = asinFromUrl(location.href);
      if (current !== asin) { asin = current; videos = []; categoryChosen = false; dismissed = null; since = Date.now(); ctx.setTimeout(render, 1600); }
      if (!asin) { host.remove(); return; }
      void add(asin, parseVideos(document)); // keep collecting even if the card is closed
      void peek();
      if (asin === dismissed) return;
      if (!host.isConnected) document.body.append(host);
      render();
    };

    category.addEventListener('change', () => { categoryChosen = true; render(); });
    share.addEventListener('input', () => {
      render();
      const n = Number(share.value);
      if (share.value !== '' && Number.isFinite(n) && n >= 0 && n <= 100) void saveShare(n);
    });
    const copyText = async (text: string) => {
      try { await navigator.clipboard.writeText(text); return true; } catch { /* fall through to the legacy path */ }
      const ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.append(ta); ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    };
    $('copy').addEventListener('click', async () => {
      const rows = await loadRows();
      const ok = rows.length > 0 && await copyText(toTsv(rows));
      $('saved').textContent = ok ? `Copied ${rows.length} ${rows.length === 1 ? 'row' : 'rows'}. Paste into a spreadsheet.` : 'Nothing to copy yet';
    });
    $('clear').addEventListener('click', async () => { await clearRows(); await refreshSaved(); });
    void refreshSaved();

    $('close').addEventListener('click', () => { dismissed = asin; host.remove(); });

    // The toolbar popup asks whether a card exists here and can bring a closed card back.
    browser.runtime.onMessage.addListener((message, _sender, reply) => {
      if (message?.filmcue === 'status') reply({ product: asin !== null, shown: host.isConnected });
      else if (message?.filmcue === 'show') { dismissed = null; scan(); reply({ ok: true }); }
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
