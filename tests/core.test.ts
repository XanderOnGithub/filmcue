// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { summarize } from '../lib/counts';
import { asinFromUrl, mergeVideo, parseProduct, parseResponse, parseVideos } from '../lib/parser';
import { detectCategory, estimateEarnings, estimateUnits, verdictFor } from '../lib/scoring';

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
    expect(p).toEqual({ asin: 'B0HJH8LN7P', price: 1039.99, bsr: 1234, boughtPastMonth: 5000, videoTotal: null, category: 'Electronics' });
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
    expect(summarize('A', [], 7).ready).toBe(false);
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
