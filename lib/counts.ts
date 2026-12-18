import type { Placement, Video } from './parser';

export function summarize(asin: string, videos: Video[], amazonTotal: number | null = null, settled = false, emptySection = false) {
  const upperInfluencer = videos.filter((v) => v.creatorType === 'Influencer' && v.placement === 'upper').length;
  const influencer = videos.filter((v) => v.creatorType === 'Influencer');
  const isExact = (v: Video) => v.sourceAsin === asin || !!v.tagged?.includes(asin);
  const exact = influencer.filter(isExact).length;
  const unknownVariant = influencer.filter((v) => !v.sourceAsin && !v.tagged?.length).length;
  const placement: Placement = videos.some((v) => v.placement === 'upper') || (emptySection && videos.length === 0)
    ? 'upper' // an empty section means the first new video takes the upper slot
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
    // Ready once the page has told us something about its videos, or has had time to (settled).
    ready: settled || emptySection || amazonTotal !== null || videos.length > 0,
    creators: new Set(videos.map((v) => v.creator).filter(Boolean)).size,
    newest: newestAge(videos),
    exact,
    unknownVariant,
    sibling: influencer.length - exact - unknownVariant,
    upperInfluencer,
    seller: videos.filter((v) => v.creatorType === 'Seller').length,
    unclassified,
    placement,
  };
}

const time = (age: string) => { const t = Date.parse(age); return Number.isNaN(t) ? null : t; };

/** Most recent upload date among the videos, as Amazon prints it, or null. */
export function newestAge(videos: Video[]): string | null {
  let best: { age: string; t: number } | null = null;
  for (const v of videos) {
    const t = v.age ? time(v.age) : null;
    if (v.age && t !== null && (!best || t > best.t)) best = { age: v.age, t };
  }
  return best?.age ?? null;
}
