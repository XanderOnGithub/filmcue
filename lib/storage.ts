import { browser } from 'wxt/browser';
import { mergeVideo, type Video } from './parser';

const key = (asin: string) => `videos:${asin}`;
let queue: Promise<unknown> = Promise.resolve();

/** Merge videos into the saved registry for an ASIN and return everything known. */
export function remember(asin: string, videos: Video[]): Promise<Video[]> {
  const run = async () => {
    const stored = (await browser.storage.local.get(key(asin)))[key(asin)] as Video[] | undefined;
    const all = new Map((stored ?? []).map((v) => [v.id, v]));
    for (const v of videos) all.set(v.id, all.has(v.id) ? mergeVideo(all.get(v.id)!, v) : v);
    const result = [...all.values()];
    if (JSON.stringify(result) !== JSON.stringify(stored ?? [])) {
      await browser.storage.local.set({ [key(asin)]: result });
    }
    return result;
  };
  const next = queue.then(run, run);
  queue = next;
  return next;
}
