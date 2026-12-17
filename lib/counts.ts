import type { Placement, Video } from './parser';

export function summarize(asin: string, videos: Video[]) {
  const influencer = videos.filter((v) => v.creatorType === 'Influencer');
  const exact = influencer.filter((v) => v.sourceAsin === asin).length;
  const unknownVariant = influencer.filter((v) => !v.sourceAsin).length;
  const placement: Placement = videos.some((v) => v.placement === 'upper')
    ? 'upper'
    : videos.some((v) => v.placement === 'bottom_only') ? 'bottom_only' : 'none';
  return {
    // Every influencer video shown on the page competes for viewers, whichever variant it pays on.
    competitors: influencer.length,
    exact,
    unknownVariant,
    sibling: influencer.length - exact - unknownVariant,
    seller: videos.filter((v) => v.creatorType === 'Seller').length,
    unclassified: videos.filter((v) => v.creatorType === 'Unknown').length,
    placement,
  };
}
