import { browser } from 'wxt/browser';
import type { Row } from './export';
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

const ROWS = 'rows';

/** One saved summary row per product, for the Copy data export. Overwrites the previous row for the ASIN. */
export async function saveRow(row: Row): Promise<void> {
  const run = async () => {
    const stored = ((await browser.storage.local.get(ROWS))[ROWS] ?? {}) as Record<string, Row>;
    const { captured: _c, ...next } = row;
    const { captured: _p, ...prev } = stored[row.asin] ?? ({} as Row);
    if (JSON.stringify(next) === JSON.stringify(prev)) return;
    await browser.storage.local.set({ [ROWS]: { ...stored, [row.asin]: row } });
  };
  const next = queue.then(run, run);
  queue = next;
  await next;
}

export async function loadRows(): Promise<Row[]> {
  const stored = ((await browser.storage.local.get(ROWS))[ROWS] ?? {}) as Record<string, Row>;
  return Object.values(stored).sort((a, b) => a.captured.localeCompare(b.captured));
}

export async function clearRows(): Promise<void> {
  await browser.storage.local.remove(ROWS);
}

/** The "% of sales driven by video" guess the person last chose. */
export async function loadShare(): Promise<number | null> {
  const v = (await browser.storage.local.get('share')).share;
  return typeof v === 'number' && v >= 0 && v <= 100 ? v : null;
}

export async function saveShare(value: number): Promise<void> {
  await browser.storage.local.set({ share: value });
}
