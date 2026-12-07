import assert from 'node:assert/strict'
import { test } from '@japa/runner'
import { DateTime, Settings } from 'luxon'
import app from '@adonisjs/core/services/app'
import db from '@adonisjs/lucid/services/db'
import Booking from '#models/booking'
import Customer from '#models/customer'
import Service from '#models/service'
import User from '#models/user'
import WeeklyOpeningHour from '#models/weekly_opening_hour'
import BookingAvailabilityService from '#services/booking_availability_service'
import BookingCreationService from '#services/booking_creation_service'
import { resetRateLimiter } from '#services/rate_limiter'
import { baseUrl, postJson } from '#tests/helpers/api_client'

const localDate = '2026-12-28'
const credentials = { email: 'customer-booking@example.test', password: 'TestPassword123' }
const tables = [
  'bookings',
  'date_slot_blocks',
  'date_blocks',
  'weekly_slot_blocks',
  'weekly_breaks',
  'weekly_opening_hours',
  'booking_settings',
  'customers',
  'services',
  'users',
]
let now: DateTime
let originalClock: () => number
let user: User
let cookie: string
let customer: Customer
let service: Service

async function cleanup() {
  for (const table of tables) await db.from(table).delete()
}
async function total(table: 'bookings' | 'booking_services' | 'customers') {
  const rows = await db.from(table)
  return rows.length
}
async function send(path: string, body: object, status: number, session: string | undefined) {
  const { response } = await postJson(path, body, session)
  assert.equal(response.status, status)
  return (await response.json()) as { message?: string; code?: string; data?: any }
}
const book = (change: object, status: number, session: string | undefined = cookie) =>
  send(
    '/api/admin/bookings',
    {
      customerId: customer.id,
      serviceIds: [service.id],
      localDate,
      startsAtMinute: 540,
      ...change,
    },
    status,
    session
  )
const register = (body: object, status: number, session: string | undefined = cookie) =>
  send('/api/admin/customers', body, status, session)

test.group('administrative customers and their bookings', (group) => {
  group.each.setup(async () => {
    assert.equal(app.config.get('database.connections.sqlite.connection.filename'), ':memory:')
    await cleanup()
    resetRateLimiter()
    originalClock = Settings.now
    now = DateTime.fromISO('2026-12-01T12:00:00Z')
    Settings.now = () => now.toMillis()
    app.container.swap(BookingCreationService, () => new BookingCreationService(db, () => now))
    app.container.swap(
      BookingAvailabilityService,
      () => new BookingAvailabilityService(db, () => now)
    )
    user = await User.create({ ...credentials, role: 'admin' })
    customer = await Customer.create({
      name: 'Carlos Ferreira',
      phone: '38999123456',
      phoneNormalized: '38999123456',
    })
    service = await Service.create({ name: 'Corte', priceCents: 4500, durationMinutes: 30 })
    await WeeklyOpeningHour.create({
      weekday: 1,
      isActive: true,
      opensAtMinute: 540,
      closesAtMinute: 1080,
    })
    const login = await postJson('/api/admin/login', credentials)
    assert.equal(login.response.status, 200)
    cookie = login.cookie
  })
  group.each.teardown(async () => {
    Settings.now = originalClock
    app.container.restore(BookingCreationService)
    app.container.restore(BookingAvailabilityService)
    await cleanup()
  })

  test('books the chosen customer without changing it, with snapshots of the service', async () => {
    const before = await db.from('customers')
    const { data } = await book({}, 201)
    assert.deepEqual(data.customer, { name: 'Carlos Ferreira', phone: '38999123456' })
    assert.equal(data.serviceName, 'Corte')
    assert.equal(data.startsAtLocal, `${localDate}T09:00:00.000-03:00`)
    assert.equal(data.completedAtUtc, null)
    const saved = await Booking.findOrFail(data.id)
    assert.equal(saved.customerId, customer.id)
    assert.equal(saved.servicePriceCentsSnapshot, 4500)
    assert.deepEqual(await db.from('customers'), before)
  })

  test('is not limited per phone as the website is', async () => {
    for (const startsAtMinute of [540, 600, 660]) await book({ startsAtMinute }, 201)
    const website = {
      serviceIds: [service.id],
      reviewedServices: [
        {
          id: service.id,
          name: service.name,
          priceCents: service.priceCents,
          durationMinutes: service.durationMinutes,
        },
      ],
      localDate,
      startsAtMinute: 720,
      name: customer.name,
      phone: customer.phone,
    }
    const refused = await send('/api/bookings', website, 422, undefined)
    assert.equal(refused.code, 'PUBLIC_BOOKING_NOT_ACCEPTED')
  })

  test('two requests for different but overlapping times create a single booking', async () => {
    await service.merge({ durationMinutes: 45 }).save()
    const results = await Promise.all(
      [600, 630].map(async (startsAtMinute) => {
        const body = {
          customerId: customer.id,
          serviceIds: [service.id],
          localDate,
          startsAtMinute,
        }
        const { response } = await postJson('/api/admin/bookings', body, cookie)
        return response.status
      })
    )
    assert.deepEqual(results.sort(), [201, 409])
    assert.equal(await total('bookings'), 1)
    assert.equal(await total('booking_services'), 1)
  })

  test('two requests for the same time create a single booking', async () => {
    const results = await Promise.all(
      [1, 2].map(async () => {
        const body = {
          customerId: customer.id,
          serviceIds: [service.id],
          localDate,
          startsAtMinute: 600,
        }
        const { response } = await postJson('/api/admin/bookings', body, cookie)
        return response.status
      })
    )
    assert.deepEqual(results.sort(), [201, 409])
    assert.equal(await total('bookings'), 1)
  })

  test('refuses unavailable times, dates, services and customers without writing', async () => {
    await book({}, 201)
    const taken = await book({}, 409)
    assert.match(taken.message!, /Escolha outro/)
    await book({ startsAtMinute: 1080 }, 409)
    await book({ localDate: '2026-12-29' }, 409)
    for (const date of ['2026-11-30', '2027-01-01']) {
      const outside = await book({ localDate: date }, 422)
      assert.equal(outside.code, 'BOOKING_DATE_OUT_OF_RANGE')
    }
    await book({ customerId: customer.id + 999 }, 404)
    await service.merge({ isActive: false }).save()
    await book({ startsAtMinute: 600 }, 422)
    for (const change of [
      { customerId: String(customer.id) },
      { customerId: undefined },
      { startsAtMinute: 545 },
      { name: 'Outro nome' },
    ])
      await book({ startsAtMinute: 600, ...change }, 422)
    assert.equal(await total('bookings'), 1)
  })

  test('registers a customer and says who already has the phone', async () => {
    const { data } = await register({ name: '  Rafael Souza ', phone: '(38) 9 9876-5432' }, 201)
    assert.deepEqual(data, { id: data.id, name: 'Rafael Souza', phone: '38998765432' })
    const saved = await Customer.findOrFail(data.id)
    assert.equal(saved.phoneNormalized, '38998765432')
    const repeated = await register({ name: 'Outra pessoa', phone: '38 99876 5432' }, 409)
    assert.equal(repeated.message, 'Este telefone já está cadastrado para Rafael Souza.')
    // A legacy row may have only the original phone.
    await Customer.create({ name: 'Antigo', phone: '38911112222', phoneNormalized: null })
    await register({ name: 'Novo', phone: '(38) 91111-2222' }, 409)
    for (const body of [
      { name: 'A', phone: '38911113333' },
      { name: 'Sem telefone' },
      { name: 'Curto', phone: '9999-9999' },
    ])
      await register(body, 422)
    assert.equal(await total('customers'), 3)
  })

  test('both writes require CSRF and a current administrator', async () => {
    const person = { name: 'Rafael Souza', phone: '38998765432' }
    await book({}, 401, '')
    await register(person, 401, '')
    for (const path of ['/api/admin/bookings', '/api/admin/customers']) {
      const response = await fetch(`${baseUrl}${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'accept': 'application/json', cookie },
        body: JSON.stringify(person),
      })
      assert.equal(response.status, 403)
    }
    await user.merge({ role: 'user' }).save()
    await book({}, 403)
    // The first refusal also ends the session.
    await register(person, 401)
    assert.equal(await total('bookings'), 0)
    assert.equal(await total('customers'), 1)
  })
  test('administrative booking rejects aggregate overflow and accepts the exact safe boundary', async () => {
    service.priceCents = Number.MAX_SAFE_INTEGER - 2
    await service.save()
    const other = await Service.create({
      name: 'Outro serviço',
      priceCents: 3,
      durationMinutes: 5,
      isActive: true,
    })
    const before = await Customer.all()
    const failure = await book({ serviceIds: [service.id, other.id] }, 422)
    assert.deepEqual(failure, {
      code: 'BOOKING_TOTAL_PRICE_INVALID',
      message: 'O valor total dos serviços excede o limite permitido. Revise a seleção.',
    })
    assert.equal(await total('bookings'), 0)
    assert.equal(await total('booking_services'), 0)
    const after = await Customer.all()
    assert.deepEqual(
      after.map((item) => item.serialize()),
      before.map((item) => item.serialize())
    )
    other.priceCents = 2
    await other.save()
    const confirmed = await book({ serviceIds: [service.id, other.id] }, 201)
    assert.equal(confirmed.data.priceCents, Number.MAX_SAFE_INTEGER)
  })
})
