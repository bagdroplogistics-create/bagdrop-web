// Run: node --experimental-strip-types tests/route-rate.test.mts   — rate chart effective 01-Jan-2027
import assert from 'node:assert/strict'
const { rateSubtotal: s, rateLines } = await import('../lib/route-rate.ts')
const { findRouteMatch: m } = await import('../lib/city-normalize.ts')
const mum = { base_price: 5000, per_bag_rate: 1800, bulk_rate: 1800, bulk_min_bags: 6 }
const del = { one_bag_price: 8000, base_price: 10000, per_bag_rate: 5000, bulk_rate: 4000, bulk_min_bags: 4 }
const hyd = { one_bag_price: 6500, base_price: 10000, per_bag_rate: 4000 }
assert.deepEqual([1, 2, 3, 5, 6, 7].map(n => s(mum, n)), [5000, 5000, 6800, 10400, 10800, 12600])
assert.deepEqual([1, 2, 3, 4, 5].map(n => s(del, n)), [8000, 10000, 15000, 16000, 20000])
assert.deepEqual([1, 2, 3, 6].map(n => s(hyd, n)), [6500, 10000, 14000, 26000])
assert.equal(s({ base_price: '5000.00', per_bag_rate: '1800.00', bulk_rate: null }, 4), 8600) // rows without the new columns
assert.equal(rateLines(del, 4)[0].kind, 'bulk')
const goa = [{ from_city: 'mumbai', to_city: 'goa', one_way: true }, { from_city: 'mumbai', to_city: 'goa airport', one_way: true }]
assert.equal(m(goa, 'Mumbai Airport (T2)', 'Goa')?.to_city, 'goa'); assert.equal(m(goa, 'Mumbai', 'Goa Airport')?.to_city, 'goa airport'); assert.equal(m(goa, 'Goa', 'Mumbai'), null)
const two = [{ from_city: 'baroda', to_city: 'delhi' }]
assert.ok(m(two, 'Delhi Airport T3', 'Vadodara') && m(two, 'Vadodara', 'Delhi Airport (T3)'))
console.log('rate chart: ok')
