// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { summarize } from '../lib/counts';
import { toTsv, type Row } from '../lib/export';
import { asinFromUrl, hasEmptyVideoSection, hasVideoCarousel, mergeVideo, parseProduct, parseResponse, parseVideos } from '../lib/parser';
import { commissionPerSale, detectCategory, isCrowded, OPEN_FIELD, estimateEarnings, estimateUnits, verdictFor } from '../lib/scoring';

const id = (n: string) => `amzn1.vse.video.${n}`;
const doc = (html: string) => new DOMParser().parseFromString(html, 'text/html');

describe('parser', () => {
  it('reads ASINs from product URLs only', () => {
    expect(asinFromUrl('https://www.amazon.com/x/dp/B0HJH8LN7P?th=1')).toBe('B0HJH8LN7P');
    expect(asinFromUrl('https://www.amazon.com/s?k=headset')).toBeNull();
  });
  it('extracts and dedupes videos with type, variant and placement', () => {
    const v = parseVideos(doc(`
      <div id="vse-ib-rvs"><div data-video-ref-id="${id('a1')}" data-creator-type="Influencer" data-product-asin="B0HJH8LN7P"></div></div>
      <div data-aci-content-id="${id('a1')}"></div>
      <div data-aci-content-id="amzn1.ive.seller.video.b2" data-creator-type="Seller"></div>
      <div data-aci-content-id="not-a-video"></div>`));
    expect(v).toEqual([
      { id: id('a1'), creatorType: 'Influencer', sourceAsin: 'B0HJH8LN7P', placement: 'upper' },
      { id: 'amzn1.ive.seller.video.b2', creatorType: 'Seller', sourceAsin: null, placement: 'bottom_only' },
    ]);
  });
  // Trimmed from amazon.com/dp/B0HJH8LN7P, 2026-12-17.
  it('reads live carousel markup, where data-video-ref-id is not the amzn1 ID', () => {
    expect(parseVideos(doc(`<div class="vse-video-item"
      data-aci-content-id="amzn1.vse.video.0e8af96858d9451faa7d4785cfa56bcb"
      data-video-ref-id="CreatorStudio:df19726258b648c2b0412b2bbf4e6d78"
      data-creator-type="Influencer" data-product-asin="B0HGDJBM7D"></div>`))).toEqual([
      { id: id('0e8af96858d9451faa7d4785cfa56bcb'), creatorType: 'Influencer', sourceAsin: 'B0HGDJBM7D', placement: 'bottom_only' },
    ]);
  });
  it('reads image-block videos from inline script JSON', () => {
    const v = parseVideos(doc(`<script>x = [
      {"groupType":"IB_G1","aciContentId":"amzn1.ive.seller.video.015313351c95431c9837877406538c36"},
      {"groupType":"IB_G2","aciContentId":"${id('d4')}"}]</script>`));
    expect(v).toEqual([
      { id: 'amzn1.ive.seller.video.015313351c95431c9837877406538c36', creatorType: 'Seller', sourceAsin: null, placement: 'none' },
      { id: id('d4'), creatorType: 'Influencer', sourceAsin: null, placement: 'upper' },
    ]);
  });
  it('reads bare IDs out of JSON as unclassified', () => {
    expect(parseResponse(JSON.stringify({ videos: [id('c3'), id('c3')] }))).toEqual([
      { id: id('c3'), creatorType: 'Unknown', sourceAsin: null, placement: 'none' },
    ]);
  });
  it('never downgrades known values', () => {
    const known = { id: 'x', creatorType: 'Influencer', sourceAsin: 'A', placement: 'upper' } as const;
    expect(mergeVideo(known, { id: 'x', creatorType: 'Unknown', sourceAsin: null, placement: 'none' })).toEqual(known);
  });
  it('reads price, BSR and bought-past-month', () => {
    const p = parseProduct(doc(`
      <div id="corePrice_feature_div"><span class="a-price"><span class="a-offscreen">$1,039.99</span></span></div>
      <div id="socialProofingAsinFaceout_feature_div">5K+ bought in past month</div>
      <div id="prodDetails">Best Sellers Rank #1,234 in Electronics</div>`), 'B0HJH8LN7P');
    expect(p).toEqual({ asin: 'B0HJH8LN7P', price: 1039.99, bsr: 1234, boughtPastMonth: 5000, videoTotal: null, category: 'Electronics', rating: null, reviews: null });
  });
  it("reads Amazon's own video total", () => {
    expect(parseProduct(doc(`<span id="videoCount">7 VIDEOS</span>`), 'A').videoTotal).toBe(7);
    expect(parseProduct(doc(`<script>x = {'totalVideoCount': 12}</script>`), 'A').videoTotal).toBe(12);
  });
});

describe('counts and scoring', () => {
  it('separates exact, sibling and unknown variants', () => {
    const mk = (i: string, sourceAsin: string | null) => ({ id: i, creatorType: 'Influencer' as const, sourceAsin, placement: 'none' as const });
    expect(summarize('A', [mk('1', 'A'), mk('2', 'B'), mk('3', null)])).toMatchObject({ competitors: 3, exact: 1, sibling: 1, unknownVariant: 1 });
  });
  it('counts videos Amazon reports but we have not seen as competition', () => {
    const seen = [{ id: '1', creatorType: 'Influencer' as const, sourceAsin: null, placement: 'bottom_only' as const }];
    expect(summarize('A', seen, 7)).toMatchObject({ total: 7, unseen: 6, competitors: 7, ready: true });
    expect(summarize('A', [], 7)).toMatchObject({ total: 7, unseen: 7, competitors: 7, ready: true });
  });
  it('detects categories', () => {
    expect(detectCategory('Video Games')).toBe('PC / TV / Video Games / Books');
    expect(detectCategory('Home & Kitchen')).toBe('Home / Furniture / Pets');
    expect(detectCategory(null)).toBe('Other');
  });
  it('gives a verdict', () => {
    expect(verdictFor(45, true)).toBe('worth');
    expect(verdictFor(20, true)).toBe('maybe');
    expect(verdictFor(4, true)).toBe('skip');
    expect(verdictFor(45, false)).toBe('unknown');
  });
  it('estimates units', () => {
    expect(estimateUnits(5000, null)).toBe(5750);
    expect(estimateUnits(null, 1)).toBe(25000);
    expect(estimateUnits(null, null)).toBeNull();
  });
  it('estimates earnings with the onsite rate', () => {
    const base = { units: 1000, price: 40, category: 'Headphones / Apparel / Shoes', conversionShare: 0.1, placement: 'upper' } as const;
    expect(estimateEarnings({ ...base, competitors: 0 })).toBeCloseTo(50);
    expect(estimateEarnings({ ...base, competitors: 1 })).toBeCloseTo(25);
    expect(estimateEarnings({ ...base, price: null, competitors: 0 })).toBeNull();
  });
});

// Trimmed from the "videoDataList" state block on amazon.com/dp/B0HJH8LN7P, 2026-12-17 (URLs removed).
const stateBlock = JSON.stringify({ pageContext: {}, videoDataList: [
  { contentId: '0430872f51ca4deeb8c4f5739cda571d', metadata: {
    formattedDuration: '0:22', relatedProductsAsins: 'B0HJHGP3CB', videoAge: 'Dec 1, 2026', creatorType: 'Influencer',
    publicName: 'Angie arias', aciContentId: 'amzn1.vse.video.0430872f51ca4deeb8c4f5739cda571d' } },
  { contentId: '0b7e0552982046c8bca3cad4c9e0d5d9', metadata: {
    relatedProductsAsins: 'B0HJH8LN7P,B0HJHL2ZGG', videoAge: 'Dec 9, 2026', creatorType: 'Seller', publicName: 'Krysenix Store',
    aciContentId: 'amzn1.ive.seller.video.0b7e0552982046c8bca3cad4c9e0d5d9' } },
] });

describe('embedded video data', () => {
  it('reads creator type, name, date and tagged products without any scrolling', () => {
    const v = parseVideos(doc(`<script type="a-state">${stateBlock}</script>`));
    expect(v).toEqual([
      { id: id('0430872f51ca4deeb8c4f5739cda571d'), creatorType: 'Influencer', sourceAsin: null, placement: 'none',
        creator: 'Angie arias', age: 'Dec 1, 2026', tagged: ['B0HJHGP3CB'], seconds: 22 },
      { id: 'amzn1.ive.seller.video.0b7e0552982046c8bca3cad4c9e0d5d9', creatorType: 'Seller', sourceAsin: null, placement: 'none',
        creator: 'Krysenix Store', age: 'Dec 9, 2026', tagged: ['B0HJH8LN7P', 'B0HJHL2ZGG'] },
    ]);
  });
  it('ignores malformed state blocks', () => {
    expect(parseVideos(doc('<script>{"videoDataList": [</script>'))).toEqual([]);
  });
  it('counts a video tagged to this ASIN as this-variant, others as sibling', () => {
    const vids = parseVideos(doc(`<script>${stateBlock.replace('"Seller"', '"Influencer"')}</script>`));
    const s = summarize('B0HJH8LN7P', vids, 2);
    expect([s.influencer, s.exact, s.sibling, s.creators, s.newest]).toEqual([2, 1, 1, 2, 'Dec 9, 2026']);
  });
  it('is ready once the page has settled, even with no videos found', () => {
    expect(summarize('B0HJH8LN7P', [], null, false).ready).toBe(false);
    expect(summarize('B0HJH8LN7P', [], null, true).ready).toBe(true);
    expect(summarize('B0HJH8LN7P', [], 3, false).ready).toBe(true);
  });
});

describe('export', () => {
  it('writes a header, one tab-separated row per product and blank columns for hand notes', () => {
    const row: Row = { asin: 'B0HJH8LN7P', title: 'Gaming\tHeadset\nPro', category: 'Video Games', price: 39.99, bsr: 78,
      bought: 5000, units: 5750, videos: 7, influencer: 5, seller: 2, exact: 0, sibling: 5, notLoaded: 0, creators: 5,
      newest: 'Dec 9, 2026', placement: 'bottom_only', upperInfluencer: 0, hasVideoSection: true, rating: 4.4, reviews: 448,
      commissionPerSale: 0.2, earnings: 20.1, verdict: 'maybe', captured: '2026-12-17' };
    const [head, line] = toTsv([row]).split('\n');
    expect(head!.split('\t').slice(-2)).toEqual(['your_call', 'notes']);
    const cols = line!.split('\t');
    expect(cols).toHaveLength(head!.split('\t').length);
    expect(cols[1]).toBe('Gaming Headset Pro');
    expect(cols.slice(-2)).toEqual(['', '']);
  });
});

// Trimmed from amazon.com/dp/B0CZPLV566 (Beats Solo 4), 2026-12-17. A brand page: video IDs are
// "ive.vendor", there is no related-videos carousel, and there is no Best Sellers Rank row.
describe('brand pages', () => {
  const beats = `<script>x = [{"creatorProfile":{},"groupType":"IB_G1","aciContentId":"amzn1.ive.vendor.video.0f76f94afbb748f2b580a967714f7e36","title":"Behind the Design"},
    {"creatorProfile":{},"groupType":"IB_G1","aciContentId":"amzn1.ive.vendor.video.04dce7d4626f42cb966e0446d1b387e8","title":"Unboxing"}]; 'totalVideoCount': 2</script>
    <span id="acrPopover" title="4.6 out of 5 stars"></span><span id="acrCustomerReviewText">(31,367)</span>
    <div id="prodDetails">Technical Details Date First Available April 30, 2024</div>`;
  it('reads brand (vendor) videos as seller videos', () => {
    const v = parseVideos(doc(beats));
    expect(v.map((x) => x.id)).toEqual([
      'amzn1.ive.vendor.video.0f76f94afbb748f2b580a967714f7e36', 'amzn1.ive.vendor.video.04dce7d4626f42cb966e0446d1b387e8']);
    expect(v.every((x) => x.creatorType === 'Seller' && x.placement === 'none')).toBe(true);
  });
  it('reads rating and review count, and tolerates a missing rank', () => {
    expect(parseProduct(doc(beats), 'B0CZPLV566')).toMatchObject({ rating: 4.6, reviews: 31367, bsr: null, category: null, videoTotal: 2 });
  });
  it('detects whether the page has a video carousel', () => {
    expect(hasVideoCarousel(doc(beats))).toBe(false);
    expect(hasVideoCarousel(doc('<div id="vse-placeholder-related-videos"></div>'))).toBe(true);
  });
  it('gives no estimate when there is no carousel to appear in', () => {
    expect(verdictFor(300, true, false)).toBe('novideo');
    expect(verdictFor(300, false, false)).toBe('unknown');
    expect(verdictFor(300, true, true)).toBe('worth');
  });
  it('computes commission per sale from price and onsite rate', () => {
    expect(commissionPerSale(99.95, 'Other')).toBe(1);
    expect(commissionPerSale(null, 'Other')).toBeNull();
  });
});

describe('crowded listings', () => {
  it('skips a crowded listing even when the estimate is large', () => {
    // Owner's call, 2026-12-17: BIODANCE eye patches, 9 influencer videos, estimate $478/mo, "too many videos".
    expect(verdictFor(478, true, true, 9)).toBe('skip');
    expect(verdictFor(478, true, true, 5)).toBe('worth');
    expect(isCrowded(7)).toBe(false);
    expect(isCrowded(8)).toBe(true);
  });
});

// Trimmed from amazon.com/dp/B0HN7K5QDW (Pulsar Xlite mouse), 2026-12-17: a Videos section with no videos.
const emptySection = `<div id="va-related-videos-widget_feature_div"><div class="a-cardui vse-vw-dp" data-elementid="vse-vw-dp-empty-widget-container">
  <div data-elementid="vse-vw-dp-empty-view" class="a-section a-spacing-small"><h2 data-elementid="vse-cards-vw-dp-widget-title">Videos</h2>
  <span data-elementid="vse-vw-dp-empty-view-message" class="a-size-base">Help others learn more about this product by uploading a video!</span>
  <a href="https://www.amazon.com/creatorhub/video/upload?productASIN=B0HN7K5QDW" data-elementid="vse-video-upload-link">Upload your video</a></div></div></div>`;

describe('empty Videos section', () => {
  it('is detected, and is not the same as having no section', () => {
    expect(hasEmptyVideoSection(doc(emptySection))).toBe(true);
    expect(hasEmptyVideoSection(doc('<div id="vse-placeholder-related-videos"></div>'))).toBe(false);
    expect(hasEmptyVideoSection(doc('<div id="vftphero-vse-related-videos"></div>'))).toBe(false);
  });
  it('is ready at once, with no competitors and the upper slot open', () => {
    expect(summarize('B0HN7K5QDW', [], 0, false, true)).toMatchObject({ ready: true, competitors: 0, total: 0, placement: 'upper' });
    expect(summarize('B0HN7K5QDW', [], null, false, false).ready).toBe(false);
  });
  it('lowers the dollar bar, because there is nobody to share with', () => {
    expect(verdictFor(OPEN_FIELD.worth, true, true, 0, true)).toBe('worth');
    expect(verdictFor(OPEN_FIELD.worth, true, true, 0, false)).toBe('maybe');
    expect(verdictFor(OPEN_FIELD.maybe, true, true, 0, true)).toBe('maybe');
    expect(verdictFor(1, true, true, 0, true)).toBe('skip');
  });
});

describe('missing price or sales', () => {
  it('still gives a call once the page is read, and only says unknown while loading', () => {
    expect(verdictFor(null, true, true, 2)).toBe('maybe');
    expect(verdictFor(null, true, true, 0, true)).toBe('maybe');
    expect(verdictFor(null, true, true, 9)).toBe('skip');
    expect(verdictFor(null, true, false)).toBe('novideo');
    expect(verdictFor(null, false)).toBe('unknown');
  });
});
