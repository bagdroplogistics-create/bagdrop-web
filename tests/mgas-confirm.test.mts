// Run: node --experimental-strip-types tests/mgas-confirm.test.mts
import assert from 'node:assert/strict'
import { register } from 'node:module'
register('data:text/javascript,' + encodeURIComponent(`
export async function resolve(spec, ctx, next) {
  try { return await next(spec, ctx) } catch (e) {
    if (spec.startsWith('.') && !/\\.[cm]?[jt]s$/.test(spec)) return next(spec + '.ts', ctx)
    throw e
  }
}`))
const M = await import('../lib/mgas-confirm-core.ts')
let n = 0
const t = (name: string, fn: () => void) => { fn(); n++; console.log('ok -', name) }
const h = (to: string, timestamp: string) => ({ to, timestamp })
const C = '2026-12-31T04:30:00.000Z' // 10:00 IST

t('confirmation = first payment_received-or-later entry', () => {
  assert.equal(M.confirmationTimestamp([h('inquiry', '2026-12-30T01:00:00Z'), h('payment_received', C), h('confirmed', '2026-12-31T06:00:00Z')]), C)
})
t('no history / pre-payment only = null (never guessed)', () => {
  assert.equal(M.confirmationTimestamp(null), null)
  assert.equal(M.confirmationTimestamp([h('quote_sent', C)]), null)
})
t('exactly +24h, any time of day (IST 10:00 / 15:30 / 23:45)', () => {
  assert.equal(M.generateAt('2026-12-31T04:30:00Z'), '2027-01-01T04:30:00.000Z')
  assert.equal(M.generateAt('2026-12-31T10:00:00Z'), '2027-01-01T10:00:00.000Z')
  assert.equal(M.generateAt('2026-12-31T18:15:00Z'), '2027-01-01T18:15:00.000Z')
})
const b = (o: object) => ({ status: 'payment_received', statusHistory: [h('payment_received', C)], alreadyGenerated: false, ...o })
t('23h59m = wait, exactly 24h = generate', () => {
  assert.equal(M.planGeneration(b({}), new Date('2027-01-01T04:29:59Z')).action, 'wait')
  assert.equal(M.planGeneration(b({}), new Date('2027-01-01T04:30:00Z')).action, 'generate')
})
t('not confirmed / test / cancelled', () => {
  assert.equal(M.planGeneration(b({ status: 'quote_sent' }), new Date('2030-01-01')).action, 'skip')
  assert.equal(M.planGeneration(b({ isTest: true }), new Date('2030-01-01')).action, 'skip')
  assert.equal(M.planGeneration(b({ status: 'cancelled' }), new Date('2030-01-01')).action, 'cancel')
})
t('already generated is always skipped (no duplicate)', () => {
  assert.equal(M.planGeneration(b({ alreadyGenerated: true }), new Date('2030-01-01')).action, 'skip')
})
t('confirmed but no timestamp = review, not generate', () => {
  assert.equal(M.planGeneration(b({ statusHistory: [] }), new Date('2030-01-01')).action, 'review')
})
t('bond status is not an input at all', () => {
  assert.equal(M.planGeneration(b({ status: 'indemnity_bond_sent' }), new Date('2027-01-02')).action, 'generate')
})
t('India vs international', () => {
  assert.equal(M.isInternationalNumber('+919825017493'), false)
  assert.equal(M.isInternationalNumber('9825017493'), false)
  assert.equal(M.isInternationalNumber('+14155550123'), true)
  assert.equal(M.isInternationalNumber('+971501234567'), true)
})

const bk = { tracking_id: 'BDA-2026-0668', customerName: 'Mr. Sachin Patel', phone: '+919825017493', flight_number: 'Etihad Airways 206', flight_datetime: '2027-01-06T05:15:00Z', pickup_date: '2027-01-06', total_bags: 3, to_city: 'Ahmedabad' }
t('codes: list up to 6, range above', () => {
  assert.equal(M.formatCodes(['MG452','MG453','MG454']), 'MG452, MG453, MG454')
  assert.equal(M.formatCodes(['MG1','MG2','MG3','MG4','MG5','MG6','MG7']), 'MG1 to MG7')
})
t('arrival time shown in IST; missing = Not provided', () => {
  assert.equal(M.arrivalTimeIst('2027-01-06T05:15:00Z'), '10:45 AM')
  assert.equal(M.arrivalTimeIst(null), 'Not provided')
})
t('customer variables follow template v6 order, client details as saved', () => {
  const v = M.customerVariables(bk, ['MG452','MG453','MG454'])
  assert.deepEqual(v, ['Mr. Sachin Patel','BDA-2026-0668','Etihad Airways 206','6 Jan 2027','10:45 AM','3','MG452, MG453, MG454', bk.to_city])
  assert.equal(M.variablesForTemplate('bagdrop_mgas_code_customer_v5', v).length, 7); assert.equal(M.variablesForTemplate('bagdrop_mgas_code_customer_v6', v).length, 8)
  assert.deepEqual(M.variablesForTemplate('bagdrop_mgas_template_v8', v), ['Mr. Sachin Patel', 'BDA-2026-0668', 'Etihad Airways 206', '6 Jan 2027, 10:45 AM', '3', 'MG452, MG453, MG454'])
  assert.equal(M.variablesForTemplate('bagdrop_mgas_template_v8', M.customerVariables({ ...bk, flight_datetime: null }, ['MG1']))[3], '6 Jan 2027')
  assert.ok(M.draftMessageText(v).includes(`2. Share your codes MG452, MG453, MG454 with the cloakroom staff at handover.`) && M.draftMessageText(v).includes(`deliver them to ${bk.to_city}.`))
  const m = M.customerVariables({ ...bk, flight_number: '', flight_datetime: null }, ['MG452'])
  assert.equal(m[2], 'Not provided'); assert.equal(m[4], 'Not provided')
})
t('arrival date is the flight date in IST, not the pickup date; no flight = pickup date', () => {
  const late = { ...bk, flight_datetime: '2027-01-05T17:30:00Z', pickup_date: '2027-01-06' } // lands 11:00 PM on 5 Jan, collected on 6 Jan
  assert.deepEqual(M.customerVariables(late, ['MG1']).slice(3, 5), ['5 Jan 2027', '11:00 PM'])
  assert.deepEqual([M.sheetRows(late, ['MG1'])[0].arrivalDate, M.sheetRows(late, ['MG1'])[0].arrivalTime, M.sheetRows(late, ['MG1'])[0].flight], ['05-01-2027', '11:00 PM', 'Etihad Airways 206'])
  assert.equal(M.customerVariables({ ...bk, flight_datetime: '2027-01-05T19:00:00Z' }, ['MG1'])[3], '6 Jan 2027') // 12:30 AM IST
  assert.equal(M.customerVariables({ ...bk, flight_datetime: null }, ['MG1'])[3], '6 Jan 2027')
})
t('sheet rows: one per bag, total only on first, no money fields', () => {
  const r = M.sheetRows(bk, ['MG452','MG453','MG454'], new Date('2026-12-31T05:00:00Z'))
  assert.equal(r.length, 3); assert.equal(r[0].totalBags, 3); assert.equal(r[1].totalBags, '')
  assert.equal(r[0].dateAssigned, '31-12-2026'); assert.equal(r[0].arrivalDate, '06-01-2027'); assert.equal(r[2].bagNo, 3)
  assert.ok(!Object.keys(r[0]).some(k => /amount|rate|price|payment/i.test(k)))
})
console.log(n, 'passed')

// Listing on the MGAS page + "Create code now"
{
  const C = await import('../lib/mgas-core.ts')
  const now = new Date('2027-01-01T12:00:00Z'), live = '2026-12-30T18:30:00Z'
  const hist = (t: string) => [{ to: 'payment_received', timestamp: t }]
  const bk = { id: '1', tracking_id: 'x', status: 'payment_received', title: null, customer_name: 'A', customer_phone: '+1555', from_city: 'Mumbai Airport (T2)', to_city: 'Surat', pickup_address: '', pickup_date: '2027-01-10', flight_number: null, flight_datetime: null, total_bags: 2, service_type: 'airport-to-doorstep', service_label: null, is_test: false, status_history: hist('2027-01-01T10:00:00Z') }
  const L = (o = {}) => C.mgasListing({ ...bk, ...o }, live, false, now)
  assert.equal(L().joinsQueue, true)
  assert.deepEqual([L({ service_type: 'intercity' }).needsCode, L({ service_type: 'intercity' }).joinsQueue], [true, false])
  assert.equal(L({ service_type: 'doorstep-to-airport' }).needsCode, false)
  assert.equal(L({ from_city: 'Mumbai', pickup_address: 'Airport Terminal 1' }).needsCode, false)
  assert.equal(L({ status: 'quote_sent' }).needsCode, false)
  assert.equal(L({ status_history: [] }).reason, 'Payment date not recorded')
  assert.equal(L({ status_history: hist('2026-12-20T10:00:00Z') }).joinsQueue, false)
  const g = (o = {}) => M.planGeneration({ status: 'payment_received', statusHistory: hist('2027-01-01T10:00:00Z'), alreadyGenerated: false, ...o }, now).action
  assert.equal(g(), 'wait'); assert.equal(g({ manual: true }), 'generate'); assert.equal(g({ manual: true, statusHistory: [] }), 'generate')
  assert.equal(g({ manual: true, status: 'quote_sent' }), 'skip'); assert.equal(g({ manual: true, status: 'cancelled' }), 'cancel'); assert.equal(g({ manual: true, alreadyGenerated: true }), 'skip')
  console.log('listing + manual: ok')
}
