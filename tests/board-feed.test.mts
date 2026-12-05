// Run: node --experimental-strip-types tests/board-feed.test.mts
import assert from 'node:assert/strict'
import { register } from 'node:module'

// lib/ files import each other without extensions (Next.js style); let Node find the .ts file.
register('data:text/javascript,' + encodeURIComponent(`
export async function resolve(spec, ctx, next) {
  try { return await next(spec, ctx) } catch (e) {
    if (spec.startsWith('.') && !/\\.[cm]?[jt]s$/.test(spec)) return next(spec + '.ts', ctx)
    throw e
  }
}`))

const { toBoardItem, BOARD_STATUSES, BOARD_BOOKING_SELECT, BOARD_BOOKING_SELECT_FALLBACK, istDateDaysAgo } =
  await import('../lib/board-feed.ts')

let n = 0
const t = (name: string, fn: () => void) => { fn(); n++; console.log('ok -', name) }
const fmt = (title: string | null | undefined, name: string | null | undefined) => (name ? `${title ?? 'Mr.'} ${name}` : '')

const base = {
  id: 'uuid-1', tracking_id: 'BDA-2026-0583', status: 'indemnity_bond_sent', title: 'Ms.',
  customer_name: 'Urmila Patel', service_label: 'Doorstep → Doorstep', from_city: 'Mumbai', to_city: 'Anand',
  pickup_date: '2026-12-05', delivery_date: '2026-12-07', time_slot: '10:00 AM', total_bags: 2,
  payment_status: 'paid', driver_name: null, flight_number: null, updated_at: '2026-12-05T06:00:00Z',
}

t('never selects private columns', () => {
  for (const sel of [BOARD_BOOKING_SELECT, BOARD_BOOKING_SELECT_FALLBACK])
    for (const bad of ['phone', 'email', 'address', 'aadhaar', 'passport', 'amount', 'token', 'secure'])
      assert.ok(!sel.includes(bad), `${bad} in select`)
})
t('output has no private keys', () => {
  const item = toBoardItem({ ...base, customer_phone: '+91 99999 99999', pickup_address: '1 Main St' } as any, undefined, fmt)!
  const s = JSON.stringify(item)
  assert.ok(!s.includes('99999') && !s.includes('Main St'))
})
t('statuses run payment_received → completed', () => {
  assert.equal(BOARD_STATUSES[0], 'payment_received')
  assert.equal(BOARD_STATUSES.at(-1), 'completed')
  assert.ok(!BOARD_STATUSES.includes('quote_sent'))
})
t('shapes a bond-sent booking', () => {
  const i = toBoardItem(base, { booking_id: 'uuid-1', sent_at: '2026-12-04T10:00:00Z', signed_at: null }, fmt)!
  assert.equal(i.id, 'BDA-2026-0583'); assert.equal(i.guest, 'Ms. Urmila Patel')
  assert.equal(i.route, 'Mumbai → Anand'); assert.equal(i.bond, 'sent'); assert.equal(i.paid, true)
  assert.equal(i.picked_up, false); assert.equal(i.delivered, false); assert.equal(i.driver_assigned, false)
})
t('signed bond and delivered status', () => {
  const i = toBoardItem({ ...base, status: 'delivered', driver_name: ' Ramesh ' },
    { booking_id: 'uuid-1', sent_at: 'x', signed_at: 'y' }, fmt)!
  assert.equal(i.bond, 'signed'); assert.equal(i.picked_up, true); assert.equal(i.delivered, true)
  assert.equal(i.driver_name, 'Ramesh')
})
t('no bond row → none, unless status says sent', () => {
  assert.equal(toBoardItem({ ...base, status: 'confirmed' }, undefined, fmt)!.bond, 'none')
  assert.equal(toBoardItem(base, undefined, fmt)!.bond, 'sent')
})
t('row without tracking id is skipped', () => assert.equal(toBoardItem({ ...base, tracking_id: null }, undefined, fmt), null))
t('IST date 30 days back', () => assert.equal(istDateDaysAgo(new Date('2026-12-05T20:00:00Z'), 30), '2026-11-06'))

console.log(`\n${n} passed`)
