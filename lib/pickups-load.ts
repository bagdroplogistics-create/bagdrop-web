import { supabaseAdmin } from '@/lib/supabase'
import { formatCustomerName } from '@/lib/constants'
import {
  PICKUP_STATUSES, PICKUP_BOOKING_SELECT, PICKUP_BOOKING_SELECT_FALLBACK,
  toPickupItem, sortPickups,
  type PickupBookingRow, type PickupBondRow, type PickupItem,
} from '@/lib/pickups'

// Shared by GET /api/admin/pickups and GET /api/admin/pickups/pdf.
// Read-only: confirmed bookings with pickup_date in [from, to], plus each
// booking's indemnity bond sent/signed dates (never the bond's documents).
export async function loadPickups(from: string, to: string): Promise<PickupItem[]> {
  const run = (cols: string) => supabaseAdmin
    .from('bookings')
    .select(cols)
    .in('status', PICKUP_STATUSES)
    .eq('is_test', false)
    .gte('pickup_date', from)
    .lte('pickup_date', to)
    .order('pickup_date', { ascending: true })
    .limit(1000)

  let { data, error } = await run(PICKUP_BOOKING_SELECT)
  if (error) {
    const retry = await run(PICKUP_BOOKING_SELECT_FALLBACK)
    data = retry.data; error = retry.error
  }
  if (error) throw new Error(error.message)
  const rows = (data ?? []) as unknown as PickupBookingRow[]

  const bonds = new Map<string, PickupBondRow>()
  const ids = rows.map(r => r.id).filter(Boolean)
  for (let i = 0; i < ids.length; i += 200) {
    const { data: b, error: bErr } = await supabaseAdmin
      .from('indemnity_bonds')
      .select('booking_id, sent_at, signed_at')
      .in('booking_id', ids.slice(i, i + 200))
    if (bErr) { console.error('[pickups] bond lookup failed:', bErr.message); break }
    for (const r of (b ?? []) as PickupBondRow[]) {
      // Keep the most complete record if a booking has more than one bond row.
      const cur = bonds.get(r.booking_id)
      if (!cur || (!cur.signed_at && r.signed_at) || (!cur.sent_at && r.sent_at)) bonds.set(r.booking_id, r)
    }
  }

  const items: PickupItem[] = []
  for (const r of rows) {
    const item = toPickupItem(r, bonds.get(r.id), formatCustomerName)
    if (item) items.push(item)
  }
  return sortPickups(items)
}
