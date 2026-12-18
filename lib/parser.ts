export type CreatorType = 'Influencer' | 'Seller' | 'Unknown';
export type Placement = 'upper' | 'bottom_only' | 'none';

export interface Video {
  id: string;
  creatorType: CreatorType;
  sourceAsin: string | null;
  placement: Placement;
  /** Creator display name, when the page's video data includes it. */
  creator?: string;
  /** Upload date as Amazon prints it, e.g. "Dec 1, 2026". */
  age?: string;
  /** ASINs the video is tagged to. */
  tagged?: string[];
  seconds?: number;
}

export interface Product {
  asin: string;
  price: number | null;
  bsr: number | null;
  boughtPastMonth: number | null;
  /** Amazon's own count of videos on the listing, when the page includes it. */
  videoTotal: number | null;
  /** Top-level Best Sellers Rank category, e.g. "Video Games". */
  category: string | null;
  /** Average star rating, 0 to 5. */
  rating: number | null;
  reviews: number | null;
}

const ID_PATTERN = /amzn1\.(?:vse|ive\.(?:seller|vendor))\.video\.[A-Za-z0-9]+/g;
const IMAGE_BLOCK = /"groupType"\s*:\s*"IB_G([12])"\s*,\s*"aciContentId"\s*:\s*"(amzn1\.(?:vse|ive\.(?:seller|vendor))\.video\.[A-Za-z0-9]+)"/g;
const UPPER = '[id*="vse-ib-rvs"], [class*="vse-ib-rvs"], [id*="IB_G2"], [class*="IB_G2"], [data-placement*="IB_G2"]';

/**
 * Amazon ships per-video data (creator type, name, date, tagged products) in a JSON state block
 * ("videoDataList"), so most videos are known without scrolling to the carousel.
 */
function parseStateVideos(root: ParentNode): Video[] {
  const out: Video[] = [];
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) return node.forEach(walk);
    if (!node || typeof node !== 'object') return;
    for (const [k, v] of Object.entries(node)) {
      if (k === 'videoDataList' && Array.isArray(v)) v.forEach((item) => { const x = fromItem(item); if (x) out.push(x); });
      else walk(v);
    }
  };
  const fromItem = (item: any): Video | null => {
    const m = item?.metadata;
    const id = String(m?.aciContentId ?? (item?.contentId ? `amzn1.vse.video.${item.contentId}` : '')).match(ID_PATTERN)?.[0];
    if (!id) return null;
    const type = String(m?.creatorType ?? '').toLowerCase();
    const tagged = String(m?.relatedProductsAsins ?? '').split(',').map((a) => a.trim().toUpperCase()).filter((a) => /^[A-Z0-9]{10}$/.test(a));
    const dur = String(m?.formattedDuration ?? '').match(/^(\d+):(\d{2})$/);
    const v: Video = {
      id, placement: 'none',
      creatorType: type === 'influencer' ? 'Influencer' : type === 'seller' ? 'Seller' : 'Unknown',
      sourceAsin: null,
    };
    const name = String(m?.publicName ?? m?.vendorName ?? '').trim();
    if (name) v.creator = name.slice(0, 80);
    if (typeof m?.videoAge === 'string' && m.videoAge) v.age = m.videoAge.slice(0, 40);
    if (tagged.length) v.tagged = tagged;
    if (dur) v.seconds = Number(dur[1]) * 60 + Number(dur[2]);
    return v;
  };
  for (const script of root.querySelectorAll('script')) {
    const text = script.textContent ?? '';
    if (!text.includes('videoDataList')) continue;
    try { walk(JSON.parse(text)); } catch { /* not plain JSON; the regex paths below still apply */ }
  }
  return out;
}

/**
 * Whether the page has Amazon's related-videos carousel (or its lazy placeholder). Pages without it, such as
 * some brand and Amazon-device pages, have no slot an influencer video could appear in.
 */
/**
 * The Videos section exists but nobody has uploaded a video: Amazon shows "Help others learn more about this
 * product by uploading a video!" and an Upload button. Real markup from B0HN7K5QDW, 2026-12-17.
 */
export function hasEmptyVideoSection(root: ParentNode): boolean {
  return !!root.querySelector('[data-elementid="vse-vw-dp-empty-view"], [data-elementid="vse-vw-dp-empty-widget-container"]');
}

export function hasVideoCarousel(root: ParentNode): boolean {
  return !!root.querySelector('#vse-placeholder-related-videos, #vftphero-vse-related-videos, [data-aci-content-id][data-creator-type]');
}

export function asinFromUrl(url: string): string | null {
  return url.match(/\/(?:dp|gp\/product|gp\/aw\/d)\/([A-Z0-9]{10})(?:[/?#]|$)/i)?.[1]?.toUpperCase() ?? null;
}

function creatorTypeOf(el: Element): CreatorType {
  const raw = el.closest('[data-creator-type]')?.getAttribute('data-creator-type')
    ?? el.querySelector('[data-creator-type]')?.getAttribute('data-creator-type');
  if (raw?.toLowerCase() === 'influencer') return 'Influencer';
  if (raw?.toLowerCase() === 'seller') return 'Seller';
  if (el.closest('.segment-title-G2')) return 'Influencer';
  if (el.closest('.segment-title-G1')) return 'Seller';
  return 'Unknown';
}

/** Videos identified by Amazon's data attributes. Works on a full page or a parsed fragment. */
export function parseVideos(root: ParentNode): Video[] {
  const found = new Map<string, Video>();
  const add = (v: Video) => found.set(v.id, found.has(v.id) ? mergeVideo(found.get(v.id)!, v) : v);
  for (const el of root.querySelectorAll('[data-video-ref-id], [data-aci-content-id]')) {
    // On live pages data-video-ref-id is usually a different ID (e.g. "CreatorStudio:..."), so check both.
    const id = [el.getAttribute('data-aci-content-id'), el.getAttribute('data-video-ref-id')]
      .map((raw) => raw?.match(ID_PATTERN)?.[0]).find(Boolean);
    if (!id) continue;
    const video: Video = {
      id,
      creatorType: creatorTypeOf(el),
      sourceAsin: el.closest('[data-product-asin]')?.getAttribute('data-product-asin')?.toUpperCase() || null,
      placement: el.closest(UPPER) ? 'upper' : 'bottom_only',
    };
    add(video);
  }
  // Image-block videos exist only in inline script JSON. G1 = seller, G2 = influencer (upper placement).
  for (const script of root.querySelectorAll('script')) {
    for (const [, group, id] of (script.textContent ?? '').matchAll(IMAGE_BLOCK)) {
      add({
        id: id!,
        creatorType: group === '2' ? 'Influencer' : 'Seller',
        sourceAsin: null,
        placement: group === '2' ? 'upper' : 'none',
      });
    }
  }
  for (const v of parseStateVideos(root)) add(v);
  return [...found.values()];
}

/** Videos from an intercepted response body (HTML fragment or JSON). */
export function parseResponse(body: string): Video[] {
  const doc = new DOMParser().parseFromString(body, 'text/html');
  const found = new Map(parseVideos(doc).map((v) => [v.id, { ...v, placement: 'none' as Placement }]));
  for (const [id] of body.matchAll(ID_PATTERN)) {
    if (!found.has(id)) found.set(id, { id, creatorType: 'Unknown', sourceAsin: null, placement: 'none' });
  }
  return [...found.values()];
}

const rank: Record<Placement, number> = { none: 0, bottom_only: 1, upper: 2 };

/** New information wins; missing information never overwrites known values. */
export function mergeVideo(a: Video, b: Video): Video {
  const merged: Video = {
    id: a.id,
    creatorType: b.creatorType !== 'Unknown' ? b.creatorType : a.creatorType,
    sourceAsin: b.sourceAsin ?? a.sourceAsin,
    placement: rank[b.placement] > rank[a.placement] ? b.placement : a.placement,
  };
  for (const k of ['creator', 'age', 'tagged', 'seconds'] as const) {
    const val = b[k] ?? a[k];
    if (val !== undefined) (merged as unknown as Record<string, unknown>)[k] = val;
  }
  return merged;
}

const num = (s: string | undefined | null) => {
  const n = Number(s?.replace(/,/g, ''));
  return s && Number.isFinite(n) ? n : null;
};

export function parseProduct(doc: Document, asin: string): Product {
  const priceText = doc.querySelector(
    '#corePriceDisplay_desktop_feature_div .a-price .a-offscreen, #corePrice_feature_div .a-price .a-offscreen',
  )?.textContent;
  const price = num(priceText?.match(/\$\s*([\d,]+(?:\.\d+)?)/)?.[1]);

  const bought = doc.querySelector('#social-proofing-faceout-title-tk_bought, #socialProofingAsinFaceout_feature_div')
    ?.textContent?.match(/([\d,.]+)\s*([KM])?\+?\s*bought in past month/i);
  let boughtPastMonth = num(bought?.[1]);
  if (boughtPastMonth !== null && bought?.[2]) boughtPastMonth *= bought[2].toUpperCase() === 'K' ? 1e3 : 1e6;

  const details = doc.querySelector('#detailBulletsWrapper_feature_div, #prodDetails')?.textContent ?? '';
  const bsr = num(details.match(/Best Sellers Rank[\s\S]*?#([\d,]+)\s+in/i)?.[1]);

  const category = details.match(/Best Sellers Rank[\s\S]*?#[\d,]+\s+in\s+([^(#\n]+)/i)?.[1]?.trim() || null;

  let videoTotal = num(doc.querySelector('#videoCount')?.textContent?.match(/([\d,]+)\s*VIDEOS?/i)?.[1]);
  for (const script of doc.querySelectorAll('script')) {
    const n = num(script.textContent?.match(/["']totalVideoCount["']\s*:\s*(\d+)/)?.[1]);
    if (n !== null) videoTotal = Math.max(videoTotal ?? 0, n);
  }

  const rating = num(doc.querySelector('#acrPopover')?.getAttribute('title')?.match(/([\d.]+)\s+out of 5/i)?.[1]);
  const reviews = num(doc.querySelector('#acrCustomerReviewText')?.textContent?.match(/([\d,]+)/)?.[1]);

  return { asin, price, bsr, boughtPastMonth, videoTotal, category, rating, reviews };
}
