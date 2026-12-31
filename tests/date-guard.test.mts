import assert from 'node:assert/strict'
import { dateYearProblem, firstDateYearProblem, dateInputBounds, monthInputBounds } from '../lib/date-guard.ts'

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
console.log(`${n} passed`)
