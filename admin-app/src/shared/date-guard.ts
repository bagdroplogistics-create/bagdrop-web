// Pickup and delivery dates have to fit together. Mirrors lib/date-guard.ts on the
// website, which is what actually refuses a bad pair when the app saves; change
// MAX_DELIVERY_GAP_DAYS in both files.
export const MAX_DELIVERY_GAP_DAYS = 30

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const DAY_MS = 86_400_000

function dayOf(value: string | null | undefined): { iso: string; ms: number; text: string } | null {
  const m = /^\s*(\d{4})-(\d{2})-(\d{2})(?!\d)/.exec(value ?? '')
  if (!m) return null
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null
  return { iso: `${m[1]}-${m[2]}-${m[3]}`, ms: Date.UTC(y, mo - 1, d), text: `${d} ${MONTHS[mo - 1]} ${y}` }
}

export function deliveryDateProblem(pickup: string, delivery: string): string | null {
  const p = dayOf(pickup)
  const d = dayOf(delivery)
  if (!p || !d) return null
  const gap = Math.round((d.ms - p.ms) / DAY_MS)
  if (gap < 0) return `Delivery date (${d.text}) is before the pickup date (${p.text}). Please check both dates.`
  if (gap > MAX_DELIVERY_GAP_DAYS) {
    return `Delivery date (${d.text}) is ${gap} days after the pickup date (${p.text}). It can be at most ${MAX_DELIVERY_GAP_DAYS} days after. Please check both dates.`
  }
  return null
}

/** Days the delivery calendar offers, given the pickup date chosen so far. */
export function deliveryBounds(pickup: string): { min?: string; max?: string } {
  const p = dayOf(pickup)
  if (!p) return {}
  return { min: p.iso, max: new Date(p.ms + MAX_DELIVERY_GAP_DAYS * DAY_MS).toISOString().slice(0, 10) }
}
