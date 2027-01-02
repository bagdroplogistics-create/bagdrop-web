// BAGDROP — lib/route-rate.ts
// The one price formula for a route_pricing row (rate chart effective 01-Jan-2027). Before GST.
//   1 bag          -> one_bag_price when the route has one, else the 2-bag total (minimum charge)
//   2 bags         -> base_price
//   more           -> base_price + per_bag_rate for each bag beyond the second
//   bulk_min_bags+ -> EVERY bag at bulk_rate
// Pure: used by the quote API, the price lookup and the admin New Quote page.

export interface RateRow {
  base_price?: number | string | null
  per_bag_rate?: number | string | null
  one_bag_price?: number | string | null
  bulk_rate?: number | string | null
  bulk_min_bags?: number | string | null
}

export type RateLine = { kind: 'one' | 'upto2' | 'extra' | 'bulk'; qty: number; rate: number; amount: number }

export function isBulk(r: RateRow, bags: number): boolean {
  const min = Number(r.bulk_min_bags)
  return Number(r.bulk_rate) > 0 && min > 0 && bags >= min
}

export function rateLines(r: RateRow, bagsIn: number): RateLine[] {
  const bags = Math.max(1, Math.floor(Number(bagsIn)) || 1)
  const base = Number(r.base_price) || 0, one = Number(r.one_bag_price) || 0, extra = Number(r.per_bag_rate) || 0
  if (isBulk(r, bags)) { const b = Number(r.bulk_rate); return [{ kind: 'bulk', qty: bags, rate: b, amount: bags * b }] }
  if (bags === 1 && one > 0) return [{ kind: 'one', qty: 1, rate: one, amount: one }]
  const lines: RateLine[] = [{ kind: 'upto2', qty: Math.min(bags, 2), rate: base, amount: base }]
  if (bags > 2) lines.push({ kind: 'extra', qty: bags - 2, rate: extra, amount: (bags - 2) * extra })
  return lines
}

export const rateSubtotal = (r: RateRow, bags: number): number => rateLines(r, bags).reduce((s, l) => s + l.amount, 0)
