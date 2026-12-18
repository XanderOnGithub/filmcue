import type { Placement } from './parser';

/** Standard onsite rates (Table A). Source and check date: docs/amazon-research.md */
export const ONSITE_RATES = {
  'Luxury Beauty': 0.04,
  'Home / Furniture / Pets': 0.03,
  'Home Improvement / Lawn & Garden': 0.03,
  'Beauty / Musical / Industrial': 0.02,
  Tools: 0.0175,
  'Kitchen / Sports / Automotive': 0.0125,
  'Health & Personal Care': 0.0125,
  'Headphones / Apparel / Shoes': 0.01,
  Outdoors: 0.0075,
  'Toys / Baby / Grocery': 0.005,
  'PC / TV / Video Games / Books': 0.005,
  Other: 0.01,
} as const;

export type Category = keyof typeof ONSITE_RATES;

const PLACEMENT: Record<Placement, number> = { upper: 1.25, bottom_only: 0.9, none: 0.85 };

export function estimateUnits(boughtPastMonth: number | null, bsr: number | null): number | null {
  if (boughtPastMonth) return Math.round(boughtPastMonth * 1.15);
  if (bsr) return Math.min(25000, Math.max(10, Math.round(120000 / bsr ** 0.72)));
  return null;
}

export function estimateEarnings(input: {
  units: number | null;
  price: number | null;
  category: Category;
  conversionShare: number;
  competitors: number;
  placement: Placement;
}): number | null {
  if (input.units === null || input.price === null) return null;
  const pool = input.units * input.price * input.conversionShare * ONSITE_RATES[input.category];
  return (pool / (1 + input.competitors ** 0.9)) * PLACEMENT[input.placement];
}

const CATEGORY_MATCHES: [RegExp, Category][] = [
  [/luxury beauty/i, 'Luxury Beauty'],
  [/video games|books|computers/i, 'PC / TV / Video Games / Books'],
  [/toys|baby|grocery/i, 'Toys / Baby / Grocery'],
  [/tools & home improvement|patio, lawn/i, 'Home Improvement / Lawn & Garden'],
  [/home & kitchen|pet supplies/i, 'Home / Furniture / Pets'],
  [/kitchen|sports|automotive/i, 'Kitchen / Sports / Automotive'],
  [/health/i, 'Health & Personal Care'],
  [/beauty|musical|industrial/i, 'Beauty / Musical / Industrial'],
  [/clothing|shoes|headphones/i, 'Headphones / Apparel / Shoes'],
  [/outdoors/i, 'Outdoors'],
];

/** Best guess from Amazon's Best Sellers Rank category. The user can override it. */
export function detectCategory(name: string | null): Category {
  return CATEGORY_MATCHES.find(([pattern]) => name && pattern.test(name))?.[1] ?? 'Other';
}

export type Verdict = 'worth' | 'maybe' | 'skip' | 'unknown' | 'novideo';

/** Monthly dollar cutoffs for the verdict. Starting values, not calibrated. */
export const THRESHOLDS = { worth: 30, maybe: 10 };

/**
 * Competing videos at or above this count make the listing "Skip it" whatever the sales. First data point
 * (owner, 2026-12-17): 9 influencer videos on a 115,000-unit product was a skip. Uncalibrated.
 */
export const CROWDED_AT = 8;

export const isCrowded = (competitors: number) => competitors >= CROWDED_AT;

/** Pays per sale: price times the onsite rate. */
export function commissionPerSale(price: number | null, category: Category): number | null {
  return price === null ? null : Math.round(price * ONSITE_RATES[category] * 100) / 100;
}

/** `hasCarousel` false means the page has no related-videos section, so there is no slot to compete for. */
export function verdictFor(earnings: number | null, ready: boolean, hasCarousel = true, competitors = 0): Verdict {
  if (ready && !hasCarousel) return 'novideo';
  if (!ready || earnings === null) return 'unknown';
  if (isCrowded(competitors)) return 'skip';
  if (earnings >= THRESHOLDS.worth) return 'worth';
  return earnings >= THRESHOLDS.maybe ? 'maybe' : 'skip';
}
