import assert from 'node:assert/strict'
import { test } from '@japa/runner'
import { totalPriceCents, BookingTotalPriceInvalidError } from '#services/booking_services'

test('service totals remain exact at zero and the maximum safe integer', () => {
  assert.equal(totalPriceCents([{ priceCents: 0 }]), 0)
  assert.equal(
    totalPriceCents([{ priceCents: Number.MAX_SAFE_INTEGER - 2 }, { priceCents: 2 }]),
    Number.MAX_SAFE_INTEGER
  )
})

test('service totals reject overflow before any unsafe addition', () => {
  for (const price of [1, 2, Number.MAX_SAFE_INTEGER])
    assert.throws(
      () => totalPriceCents([{ priceCents: Number.MAX_SAFE_INTEGER }, { priceCents: price }]),
      BookingTotalPriceInvalidError
    )
  for (const priceCents of [-1, 1.5, Infinity, Number.NaN, Number.MAX_SAFE_INTEGER + 1])
    assert.throws(() => totalPriceCents([{ priceCents }]), BookingTotalPriceInvalidError)
})
