import assert from 'node:assert/strict'
import { test } from '@japa/runner'
import db from '@adonisjs/lucid/services/db'
import Booking from '#models/booking'
import Customer from '#models/customer'
import Service from '#models/service'
import User from '#models/user'
import { resetRateLimiter } from '#services/rate_limiter'
import { baseUrl, deleteJson, postJson } from '#tests/helpers/api_client'

const path = '/api/admin/services'
const data = { name: 'Corte', priceCents: 4500, durationMinutes: 45, isActive: true }
const start = Date.parse('2026-12-28T12:00:00Z')

async function cleanup() {
  for (const table of ['bookings', 'services', 'customers', 'users']) await db.from(table).delete()
}
async function login() {
  const user = await User.create({
    email: 'service-delete@example.test',
    password: 'TestPassword123',
    role: 'admin',
  })
  const { response, cookie } = await postJson('/api/admin/login', {
    email: user.email,
    password: 'TestPassword123',
  })
  assert.equal(response.status, 200)
  return { user, cookie }
}
async function names() {
  const services = await Service.query().orderBy('id')
  return services.map((service) => service.name)
}

test.group('administrative service deletion', (group) => {
  group.each.setup(async () => {
    const config = db.getRawConnection('sqlite')?.config
    assert.equal((config as { connection: { filename: string } }).connection.filename, ':memory:')
    resetRateLimiter()
    await cleanup()
    return cleanup
  })

  test('deletes only the chosen service when it was never booked', async () => {
    const { cookie } = await login()
    const service = await Service.create({ ...data, id: 1234 })
    await Service.create({ ...data, name: 'Barba' })
    const { response } = await deleteJson(`${path}/${service.id}`, cookie)
    assert.equal(response.status, 204)
    assert.equal(await response.text(), '')
    assert.equal(response.headers.get('cache-control'), 'no-store')
    assert.deepEqual(await names(), ['Barba'])
    const repeated = await deleteJson(`${path}/${service.id}`, cookie)
    assert.equal(repeated.response.status, 404)
  })

  for (const status of ['confirmed', 'cancelled'] as const) {
    test(`keeps a service with a ${status} booking in its history`, async () => {
      const { user, cookie } = await login()
      const service = await Service.create(data)
      const customer = await Customer.create({
        name: 'Cliente',
        phone: '71999999999',
        phoneNormalized: '71999999999',
      })
      await Booking.create({
        customerId: customer.id,
        serviceId: service.id,
        startsAtUtc: start,
        endsAtUtc: start + 3600000,
        localDate: '2026-12-28',
        startsAtMinute: 540,
        status,
        serviceNameSnapshot: service.name,
        servicePriceCentsSnapshot: service.priceCents,
        ...(status === 'cancelled'
          ? { cancelledAtUtc: start, cancelledByUserId: user.id, cancellationReason: 'Motivo' }
          : {}),
      })
      const before = await db.from('bookings').first()
      const { response } = await deleteJson(`${path}/${service.id}`, cookie)
      assert.equal(response.status, 409)
      const body = (await response.json()) as { message: string }
      assert.ok(body.message.includes('tem reservas no histórico'))
      assert.deepEqual(await names(), ['Corte'])
      assert.deepEqual(await db.from('bookings').first(), before)
    })
  }

  test('requires a valid ID, an administrator and CSRF', async () => {
    const { user, cookie } = await login()
    const service = await Service.create(data)
    for (const id of ['999999', 'abc', '0', '-1', '1.5', '9007199254740992']) {
      const { response } = await deleteJson(`${path}/${id}`, cookie)
      assert.equal(response.status, 404)
      assert.deepEqual(await response.json(), { message: 'Serviço não encontrado.' })
    }
    const anonymous = await deleteJson(`${path}/${service.id}`)
    assert.equal(anonymous.response.status, 401)
    const forged = await fetch(`${baseUrl}${path}/${service.id}`, {
      method: 'DELETE',
      headers: { Accept: 'application/json', Cookie: cookie },
    })
    assert.equal(forged.status, 403)
    user.role = 'user'
    await user.save()
    const revoked = await deleteJson(`${path}/${service.id}`, cookie)
    assert.equal(revoked.response.status, 403)
    assert.deepEqual(await names(), ['Corte'])
  })
})
