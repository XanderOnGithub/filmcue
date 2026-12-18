import type { Placement, Video } from './parser';

export function summarize(asin: string, videos: Video[], amazonTotal: number | null = null) {
  const influencer = videos.filter((v) => v.creatorType === 'Influencer');
  const exact = influencer.filter((v) => v.sourceAsin === asin).length;
  const unknownVariant = influencer.filter((v) => !v.sourceAsin).length;
  const placement: Placement = videos.some((v) => v.placement === 'upper')
    ? 'upper'
    : videos.some((v) => v.placement === 'bottom_only') ? 'bottom_only' : 'none';
  const unclassified = videos.filter((v) => v.creatorType === 'Unknown').length;
  // Videos Amazon says exist but we haven't seen. Assumed to be competition until we know otherwise.
  const unseen = Math.max(0, (amazonTotal ?? 0) - videos.length);
  return {
    total: videos.length + unseen,
    unseen,
    influencer: influencer.length,
    // Every influencer video competes for viewers, whichever variant it pays on.
    competitors: influencer.length + unclassified + unseen,
    // The carousel lazy-loads; until something from it arrives, any verdict would be premature.
    ready: influencer.length > 0 || placement !== 'none',
    exact,
    unknownVariant,
    sibling: influencer.length - exact - unknownVariant,
    seller: videos.filter((v) => v.creatorType === 'Seller').length,
    unclassified,
    placement,
  };
}
