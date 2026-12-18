export type CreatorType = 'Influencer' | 'Seller' | 'Unknown';
export type Placement = 'upper' | 'bottom_only' | 'none';

export interface Video {
  id: string;
  creatorType: CreatorType;
  sourceAsin: string | null;
  placement: Placement;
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
}

const ID_PATTERN = /amzn1\.(?:vse|ive\.seller)\.video\.[A-Za-z0-9]+/g;
const IMAGE_BLOCK = /"groupType"\s*:\s*"IB_G([12])"\s*,\s*"aciContentId"\s*:\s*"(amzn1\.(?:vse|ive\.seller)\.video\.[A-Za-z0-9]+)"/g;
const UPPER = '[id*="vse-ib-rvs"], [class*="vse-ib-rvs"], [id*="IB_G2"], [class*="IB_G2"], [data-placement*="IB_G2"]';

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
  return {
    id: a.id,
    creatorType: b.creatorType !== 'Unknown' ? b.creatorType : a.creatorType,
    sourceAsin: b.sourceAsin ?? a.sourceAsin,
    placement: rank[b.placement] > rank[a.placement] ? b.placement : a.placement,
  };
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

  return { asin, price, bsr, boughtPastMonth, videoTotal, category };
}
