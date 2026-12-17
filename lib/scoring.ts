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
