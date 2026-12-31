import assert from 'node:assert/strict'
import {
  dateYearProblem, firstDateYearProblem, dateInputBounds, monthInputBounds,
  deliveryDateProblem, changedDeliveryDateProblem, deliveryInputBounds, MAX_DELIVERY_GAP_DAYS,
} from '../lib/date-guard.ts'
import * as app from '../admin-app/src/shared/date-guard.ts'

let n = 0
const t = (name: string, fn: () => void) => { fn(); n++; console.log('ok -', name) }
const now = new Date('2026-12-31T06:00:00Z')

t('refuses a two-digit year, which browsers send as 0026', () => {
  const p = dateYearProblem('Pickup date', '0026-12-25', now)
  assert.match(p!, /Pickup date has the year 0026/)
  assert.match(p!, /between 2020 and 2028/)
})
t('refuses 1926, 2062 and five-digit years', () => {
  for (const v of ['1926-12-25', '2062-12-25', '20261-12-25']) assert.ok(dateYearProblem('Date', v, now), v)
})
t('refuses an impossible report month', () => {
  assert.ok(dateYearProblem('Report month', '0026-12-01', now))
  assert.ok(dateYearProblem('Report month', '0026-12', now))
})
t('accepts ordinary dates, months and date-times', () => {
  for (const v of ['2020-01-01', '2026-12-25', '2027-01-06', '2028-12-31', '2026-12', '2026-12-25 10:30', '2026-12-25T10:30:00.000Z'])
    assert.equal(dateYearProblem('Date', v, now), null, v)
})
t('leaves blank, missing and non-ISO values alone', () => {
  for (const v of ['', '   ', null, undefined, 42, '25/12/2026', 'tomorrow']) assert.equal(dateYearProblem('Date', v, now), null)
})
t('reports the first bad date by its label', () => {
  assert.equal(firstDateYearProblem({ 'Pickup date': '2026-12-25', 'Delivery date': null }, now), null)
  assert.match(firstDateYearProblem({ 'Pickup date': '2026-12-25', 'Delivery date': '0027-01-02' }, now)!, /^Delivery date/)
})
t('input limits match the server rule', () => {
  assert.deepEqual(dateInputBounds(now), { min: '2020-01-01', max: '2028-12-31' })
  assert.deepEqual(monthInputBounds(now), { min: '2020-01', max: '2028-12' })
})

const ODD = { pickup: '2027-01-06', delivery: '2027-12-09' }
t('refuses pickup 6 January 2027 with delivery 9 December 2027', () => {
  const p = deliveryDateProblem(ODD)!
  assert.match(p, /9 Dec 2027/); assert.match(p, /6 Jan 2027/); assert.match(p, /337 days/); assert.match(p, /at most 30 days/)
})
t('refuses a delivery before the pickup, even by a day', () => {
  assert.match(deliveryDateProblem({ pickup: '2027-01-13', delivery: '2026-11-17' })!, /is before the pickup date/)
  assert.ok(deliveryDateProblem({ pickup: '2027-01-06', delivery: '2027-01-05' }))
})
t('allows same day up to the limit and refuses the day after it', () => {
  assert.equal(MAX_DELIVERY_GAP_DAYS, 30)
  for (const d of ['2027-01-06', '2027-01-09', '2027-02-05']) assert.equal(deliveryDateProblem({ pickup: '2027-01-06', delivery: d }), null, d)
  assert.ok(deliveryDateProblem({ pickup: '2027-01-06', delivery: '2027-02-06' }))
  assert.equal(deliveryDateProblem({ pickup: '2026-12-31', delivery: '2027-01-02' }), null)
})
t('reads date-times by their day and leaves blanks alone', () => {
  assert.ok(deliveryDateProblem({ pickup: '2027-01-06T10:30', delivery: '2027-12-09' }))
  assert.equal(deliveryDateProblem({ pickup: '2027-01-06T23:30', delivery: '2027-01-07' }), null)
  for (const d of ['', null, undefined, 'tomorrow']) assert.equal(deliveryDateProblem({ pickup: '2027-01-06', delivery: d }), null)
})
t('group events may fall before the pickup window but not long after it', () => {
  assert.equal(deliveryDateProblem({ pickup: '2027-01-06', delivery: '2027-01-04' }, { allowBefore: true }), null)
  assert.ok(deliveryDateProblem(ODD, { allowBefore: true }))
})
t('a saved odd pair can be saved again unchanged and corrected, but not made odd another way', () => {
  assert.equal(changedDeliveryDateProblem(ODD, ODD), null)
  assert.equal(changedDeliveryDateProblem({ ...ODD, delivery: '2027-01-09' }, ODD), null)
  assert.ok(changedDeliveryDateProblem({ ...ODD, delivery: '2027-11-09' }, ODD))
  assert.ok(changedDeliveryDateProblem(ODD, { pickup: '2027-01-06', delivery: '2027-01-09' }))
  assert.ok(changedDeliveryDateProblem(ODD, { pickup: null, delivery: null }))
})
t('the delivery box offers only the days that would be accepted', () => {
  assert.deepEqual(deliveryInputBounds('2027-01-06', now), { min: '2027-01-06', max: '2027-02-05' })
  assert.deepEqual(deliveryInputBounds('', now), dateInputBounds(now))
  assert.deepEqual(deliveryInputBounds('0027-01-06', now), dateInputBounds(now))
  assert.equal(deliveryInputBounds('2028-12-20', now).max, '2028-12-31')
})
t('the phone app copy agrees with the website rule', () => {
  assert.equal(app.MAX_DELIVERY_GAP_DAYS, MAX_DELIVERY_GAP_DAYS)
  for (const [p, d] of [['2027-01-06', '2027-12-09'], ['2027-01-06', '2027-01-05'], ['2027-01-06', '2027-02-05'], ['2027-01-06', '2027-02-06'], ['', '2027-01-06']])
    assert.equal(app.deliveryDateProblem(p, d), deliveryDateProblem({ pickup: p, delivery: d }), `${p} ${d}`)
  assert.deepEqual(app.deliveryBounds('2027-01-06'), { min: '2027-01-06', max: '2027-02-05' })
})
console.log(`${n} passed`)
