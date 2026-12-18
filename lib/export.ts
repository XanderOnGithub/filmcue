// Test-data export. Pure: no DOM or browser APIs.

export interface Row {
  asin: string;
  title: string;
  category: string;
  price: number | null;
  bsr: number | null;
  bought: number | null;
  units: number | null;
  videos: number;
  influencer: number;
  seller: number;
  exact: number;
  sibling: number;
  notLoaded: number;
  creators: number;
  newest: string;
  placement: string;
  upperInfluencer: number;
  hasVideoSection: boolean;
  rating: number | null;
  reviews: number | null;
  commissionPerSale: number | null;
  earnings: number | null;
  verdict: string;
  captured: string;
}

export const COLUMNS: { key: keyof Row; header: string }[] = [
  { key: 'asin', header: 'asin' }, { key: 'title', header: 'title' }, { key: 'category', header: 'category' },
  { key: 'price', header: 'price' }, { key: 'bsr', header: 'bsr' }, { key: 'bought', header: 'bought_past_month' },
  { key: 'units', header: 'est_units' }, { key: 'videos', header: 'videos' }, { key: 'influencer', header: 'influencer' },
  { key: 'seller', header: 'seller' }, { key: 'exact', header: 'this_variant' }, { key: 'sibling', header: 'other_variants' },
  { key: 'notLoaded', header: 'not_loaded' }, { key: 'creators', header: 'creators' }, { key: 'newest', header: 'newest_video' },
  { key: 'placement', header: 'placement' }, { key: 'upperInfluencer', header: 'upper_influencer' },
  { key: 'hasVideoSection', header: 'has_video_section' }, { key: 'rating', header: 'rating' }, { key: 'reviews', header: 'reviews' },
  { key: 'commissionPerSale', header: 'commission_per_sale' }, { key: 'earnings', header: 'est_monthly_usd' }, { key: 'verdict', header: 'verdict' },
  { key: 'captured', header: 'captured' },
];

/** Columns the person fills in by hand after pasting into a spreadsheet. */
export const MANUAL_HEADERS = ['your_call', 'notes'];

const cell = (v: unknown) => (v === null || v === undefined ? '' : String(v)).replace(/[\t\r\n]+/g, ' ').trim();

export function toTsv(rows: Row[]): string {
  const head = [...COLUMNS.map((c) => c.header), ...MANUAL_HEADERS].join('\t');
  const body = rows.map((r) => [...COLUMNS.map((c) => cell(r[c.key])), '', ''].join('\t'));
  return [head, ...body].join('\n');
}
