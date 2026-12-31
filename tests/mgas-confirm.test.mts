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
console.log(n, 'passed')
