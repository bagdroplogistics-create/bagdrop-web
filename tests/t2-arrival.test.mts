import test from 'node:test'
import assert from 'node:assert/strict'
import { isMumbaiT2Arrival, hasArrivalTime, t2ArrivalTimeMissing, flightFixups, asIst, arrivalTimeLabel, istParts, pickupAfterLanding, t2FlightForDb } from '../lib/t2-arrival.ts'

const T2 = { serviceId: 'airport-delivery', fromCity: 'mumbai-airport-t2', toCity: 'baroda', pickupAddress: 'Arrivals', date: '2027-01-20', flightDateTime: '', flightNumber: '' }

test('1. T2 arrival with a time is accepted', () => assert.equal(t2ArrivalTimeMissing({ ...T2, flightDateTime: '2027-01-20T18:05' }), false))
test('2. T2 arrival without a time is blocked (also date only, or time only)', () => {
  for (const v of ['', '2027-01-20', '18:05', '2027-01-20T', '2027-01-20T99:99']) assert.equal(t2ArrivalTimeMissing({ ...T2, flightDateTime: v }), true, v)
})
test('2b. rule covers every service that starts at T2', () => {
  for (const s of ['airport-delivery', 'excess-baggage', 'door-to-door', 'destination-weddings', 'corporate-travel', 'student-relocation']) assert.equal(t2ArrivalTimeMissing({ ...T2, serviceId: s }), true, s)
})
test('3. T2 departure is not affected', () => {
  assert.equal(t2ArrivalTimeMissing({ ...T2, fromCity: 'baroda', pickupAddress: 'Home' }), false)
  assert.equal(isMumbaiT2Arrival('Mumbai', 'Mumbai Airport T2', 'doorstep-to-airport'), false)
})
test('4. other airports and other Mumbai pickups are not affected', () => {
  for (const c of ['delhi-airport-t3', 'hyderabad-airport', 'navi-mumbai', 'mumbai', 'ahmedabad', 'Delhi T2', null]) assert.equal(isMumbaiT2Arrival(c, 'Airport'), false, String(c))
  assert.equal(isMumbaiT2Arrival('mumbai', 'Tower T2, Andheri East'), false)
  assert.equal(isMumbaiT2Arrival('mumbai', 'Mumbai Airport Terminal 1'), false)
})
test('saved labels and typed text are recognised', () => {
  for (const c of ['Mumbai Airport (T2)', 'Mumbai Airport T2', 'Mumbai T2', 'mumbai terminal 2']) assert.equal(isMumbaiT2Arrival(c), true, c)
  assert.equal(isMumbaiT2Arrival('Mumbai', 'Mumbai T2 Terminal'), true)
})
test('5/6. changing the selection updates the rule and the stored time', () => {
  const filled = { ...T2, flightDateTime: '2027-01-20T18:05', flightNumber: 'AI302' }
  const other = { ...filled, serviceId: 'door-to-door', fromCity: 'baroda' }
  assert.equal(t2ArrivalTimeMissing(other), false)
  assert.deepEqual(flightFixups(filled, other), { flightDateTime: '', flightNumber: '' })
  assert.deepEqual(flightFixups(filled, { ...filled, fromCity: 'delhi-airport-t3' }), {}) // flight section still visible: keep
  assert.equal(t2ArrivalTimeMissing({ ...other, flightDateTime: '', fromCity: 'mumbai-airport-t2' }), true)
  assert.deepEqual(flightFixups(filled, { ...filled, date: '2027-01-22' }), { flightDateTime: '2027-01-22T18:05' })
  assert.deepEqual(flightFixups(other, { ...other, date: '2027-01-22' }), {})
})
test('pickup set before landing moves to just after it, T2 arrivals only', () => {
  const s = { ...T2, date: '2027-01-06', timeSlotId: '20:00', flightDateTime: '2027-01-06T20:05' }
  assert.deepEqual(pickupAfterLanding(s), { date: '2027-01-06', timeSlotId: '20:30' })
  assert.deepEqual(pickupAfterLanding({ ...s, timeSlotId: '13:00', flightDateTime: '2027-01-06T20:00' }), { date: '2027-01-06', timeSlotId: '20:00' })
  assert.deepEqual(pickupAfterLanding({ ...s, flightDateTime: '2027-01-06T23:45' }), { date: '2027-01-07', timeSlotId: '00:00' })
  assert.deepEqual(pickupAfterLanding({ ...s, flightDateTime: '2027-01-08T02:10' }), { date: '2027-01-08', timeSlotId: '02:30' })
  // different day than the flight, earlier or later: follows the flight
  assert.deepEqual(pickupAfterLanding({ ...s, date: '2027-01-07' }), { date: '2027-01-06', timeSlotId: '20:30' })
  assert.deepEqual(pickupAfterLanding({ ...s, timeSlotId: '09:00', flightDateTime: '2027-01-05T23:00' }), { date: '2027-01-05', timeSlotId: '23:00' })
  assert.equal(pickupAfterLanding({ ...s, date: '2027-01-07', timeSlotId: '00:30', flightDateTime: '2027-01-06T23:45' }), null) // rolled past midnight: fine
  for (const ok of [{ timeSlotId: '20:30' }, { timeSlotId: '20:05' }, { timeSlotId: '23:30' }, { fromCity: 'delhi-airport-t3' }, { fromCity: 'baroda', pickupAddress: 'Home' }, { timeSlotId: '08:00 – 10:00' }, { flightDateTime: '' }]) assert.equal(pickupAfterLanding({ ...s, ...ok }), null, JSON.stringify(ok))
  assert.equal(t2FlightForDb(s), '2027-01-06T20:05:00+05:30')
  assert.equal(t2FlightForDb({ ...s, fromCity: 'baroda' }), null)
})
test('time is saved and shown as Indian time', () => {
  assert.equal(asIst('2027-01-20T18:05'), '2027-01-20T18:05:00+05:30')
  assert.equal(asIst('2027-01-20T12:35:00+00:00'), '2027-01-20T12:35:00+00:00')
  const db = new Date(asIst('2027-01-20T00:30')).toISOString()
  assert.equal(arrivalTimeLabel(db), '12:30 AM')
  assert.deepEqual(istParts(db), { date: '2027-01-20', time: '00:30' })
  assert.equal(arrivalTimeLabel(null), null)
  assert.equal(hasArrivalTime('2027-01-20T00:30'), true)
})

{
  const { quoteFlightForBooking: q } = await import('../lib/t2-arrival.ts')
  const t2 = { from_city: 'Mumbai Airport (T2)', pickup_address: '', service_type: 'airport-to-doorstep', flight_datetime: null as string | null }
  const eq = (a: unknown, b: unknown) => { if (a !== b) throw new Error(`${a} !== ${b}`) }
  eq(q('2027-01-02 04:00', null, t2), '2027-01-02T04:00:00+05:30')
  eq(q('2027-01-02 04:00', '2027-01-02T04:00:00+00:00', t2), '2027-01-02T04:00:00+05:30')      // saved earlier, booking still empty
  eq(q('2027-01-02 04:00', '2027-01-02T04:00:00+00:00', { ...t2, flight_datetime: '2027-01-01T22:35:00+00:00' }), null) // exact time kept
  eq(q('2027-01-02 05:00', '2027-01-02T04:00:00+00:00', { ...t2, flight_datetime: '2027-01-01T22:35:00+00:00' }), '2027-01-02T05:00:00+05:30')
  eq(q('2027-01-02', null, t2), null)
  eq(q('2027-01-02 04:00', null, { ...t2, service_type: 'doorstep-to-airport' }), null)
  console.log('quotation flight time -> booking: ok')
}

{
  const { from24, to24 } = await import('../lib/time-ampm.ts')
  for (let i = 0; i < 1440; i++) { const v = `${String(Math.floor(i / 60)).padStart(2, '0')}:${String(i % 60).padStart(2, '0')}`; if (to24(from24(v)) !== v) throw new Error(v) }
  const ok = to24({ h: '1', m: '30', p: 'PM' }) === '13:30' && to24({ h: '12', m: '05', p: 'AM' }) === '00:05' && to24({ h: '12', m: '05', p: 'PM' }) === '12:05' && to24({ h: '1', m: '30', p: '' }) === ''
  if (!ok) throw new Error('AM/PM')
  console.log('AM/PM picker: ok')
}
