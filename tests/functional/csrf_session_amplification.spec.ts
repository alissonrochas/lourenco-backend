import assert from 'node:assert/strict'
import { test } from '@japa/runner'
import { configProvider } from '@adonisjs/core'
import app from '@adonisjs/core/services/app'
import db from '@adonisjs/lucid/services/db'
import SessionMiddleware from '@adonisjs/session/session_middleware'
import { DateTime } from 'luxon'
import { CSRF_BOOTSTRAP_LIMIT } from '#middleware/csrf_bootstrap_rate_limit_middleware'
import { rateLimiter, resetRateLimiter } from '#services/rate_limiter'
import User from '#models/user'
import Service from '#models/service'
import WeeklyOpeningHour from '#models/weekly_opening_hour'
import { baseUrl, getJson, mergeCookies } from '#tests/helpers/api_client'

let calls: { constructed: number; read: number; write: number; touch: number; destroy: number }
const path = '/api/csrf'
async function count() {
  const row = await db.from('sessions').count('* as total').first()
  return Number(row.total)
}
async function bootstrap() {
  const response = await getJson(path)
  assert.equal(response.status, 200)
  return mergeCookies('', response)
}
function token(cookie: string) {
  const value = cookie.split(/;\s*/).find((item) => item.startsWith('XSRF-TOKEN='))
  assert.ok(value)
  return decodeURIComponent(value.slice('XSRF-TOKEN='.length))
}
async function write(url: string, body: unknown, cookie: string) {
  const response = await fetch(`${baseUrl}${url}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Cookie': cookie,
      'X-XSRF-TOKEN': token(cookie),
    },
    body: JSON.stringify(body),
  })
  return { response, cookie: mergeCookies(cookie, response) }
}
function blocked(response: Response) {
  assert.equal(response.status, 429)
  assert.equal(response.headers.get('cache-control'), 'no-store')
  assert.equal(response.headers.has('set-cookie'), false)
  assert.ok(response.headers.get('content-type')?.includes('application/json'))
  const retry = Number(response.headers.get('retry-after'))
  assert.ok(Number.isFinite(retry) && retry > 0 && retry <= 60)
}

test.group('CSRF bootstrap with official database store in isolated SQLite', (group) => {
  group.each.setup(async () => {
    assert.equal(app.config.get('database.connections.sqlite.connection.filename'), ':memory:')
    for (const table of [
      'bookings',
      'sessions',
      'date_slot_blocks',
      'date_blocks',
      'weekly_slot_blocks',
      'weekly_breaks',
      'weekly_opening_hours',
      'booking_settings',
      'customers',
      'services',
      'users',
    ])
      await db.from(table).delete()
    resetRateLimiter()
    calls = { constructed: 0, read: 0, write: 0, touch: 0, destroy: 0 }
    const config = await configProvider.resolve<ConstructorParameters<typeof SessionMiddleware>[0]>(
      app,
      app.config.get('session')
    )
    assert.ok(config)
    const database = config.stores.database
    assert.ok(database)
    const sessions = new SessionMiddleware(
      {
        ...config,
        store: 'database',
        stores: {
          ...config.stores,
          database: (...args) => {
            calls.constructed++
            const store = database(...args)
            return {
              read(id) {
                calls.read++
                return store.read(id)
              },
              write(id, values) {
                calls.write++
                return store.write(id, values)
              },
              touch(id) {
                calls.touch++
                return store.touch(id)
              },
              destroy(id) {
                calls.destroy++
                return store.destroy(id)
              },
            }
          },
        },
      },
      await app.container.make('emitter')
    )
    app.container.swap(SessionMiddleware, () => sessions)
  })
  group.each.teardown(() => {
    app.container.restore(SessionMiddleware)
    resetRateLimiter()
  })

  test('20 independent requests persist only the quota, with no store work on refusals', async () => {
    const statuses: number[] = []
    for (let i = 0; i < 20; i++) {
      const before = { ...calls }
      const response = await getJson(path, '', 'text/html')
      statuses.push(response.status)
      if (i < CSRF_BOOTSTRAP_LIMIT) {
        assert.equal(response.status, 200)
        assert.deepEqual(await response.json(), { ok: true })
        assert.ok(response.headers.has('set-cookie'))
      } else {
        blocked(response)
        assert.deepEqual(calls, before)
      }
    }
    assert.deepEqual(statuses, [...Array(10).fill(200), ...Array(10).fill(429)])
    assert.equal(await count(), 10)
    assert.equal(calls.constructed, 10)
    assert.equal(calls.read, 10)
    assert.equal(calls.write, 10)
    assert.equal(rateLimiter.size, 1)
    const before = { ...calls }
    blocked(await getJson(path, 'adonis-session=forged; XSRF-TOKEN=forged'))
    assert.deepEqual(calls, before)
    assert.equal(await count(), 10)
  })

  test('20 concurrent independent bootstraps cannot oversubscribe the quota', async () => {
    const responses = await Promise.all(Array.from({ length: 20 }, () => getJson(path)))
    assert.equal(responses.filter((response) => response.status === 200).length, 10)
    const denied = responses.filter((response) => response.status === 429)
    assert.equal(denied.length, 10)
    denied.forEach(blocked)
    assert.equal(await count(), 10)
    assert.equal(calls.constructed, 10)
    assert.equal(calls.write, 10)
    assert.equal(rateLimiter.size, 1)
  })

  test('HEAD shares the GET quota and cannot amplify sessions after exhaustion', async () => {
    for (let i = 0; i < 10; i++) {
      const response = await fetch(`${baseUrl}${path}`, { method: 'HEAD' })
      assert.equal(response.status, 200)
    }
    const before = { ...calls }
    const response = await fetch(`${baseUrl}${path}`, { method: 'HEAD' })
    assert.equal(response.status, 429)
    assert.ok(Number(response.headers.get('retry-after')) > 0)
    assert.equal(response.headers.has('set-cookie'), false)
    blocked(await getJson(path))
    assert.deepEqual(calls, before)
    assert.equal(await count(), 10)
  })

  test('untrusted forwarded and real-IP headers cannot obtain extra HTTP bootstraps', async () => {
    // Adonis retains this resolved config object. This test models a direct,
    // untrusted connection; restore the deployment fixture after the requests.
    const config = app.config.get<{ trustProxy: (address: string) => boolean }>('app.http')
    const original = config.trustProxy
    config.trustProxy = () => false
    try {
      for (let i = 0; i < 20; i++) {
        const response = await fetch(`${baseUrl}${path}`, {
          headers: { 'X-Forwarded-For': `198.51.100.${i}`, 'X-Real-IP': `192.0.2.${i}` },
        })
        if (i < 10) assert.equal(response.status, 200)
        else blocked(response)
      }
      assert.equal(await count(), 10)
      assert.equal(rateLimiter.size, 1)
      assert.equal(calls.constructed, 10)
    } finally {
      config.trustProxy = original
    }
  })

  test('valid cookies reuse one session: bootstrap touches instead of rewriting its data', async () => {
    let cookie = await bootstrap()
    assert.equal(calls.write, 1)
    const before = await db.from('sessions').select(['id', 'data'])
    for (let i = 1; i < 10; i++) {
      const response = await getJson(path, cookie)
      assert.equal(response.status, 200)
      cookie = mergeCookies(cookie, response)
      assert.ok(token(cookie))
    }
    assert.equal(await count(), 1)
    assert.deepEqual(await db.from('sessions').select(['id', 'data']), before)
    assert.equal(calls.write, 1)
    assert.equal(calls.touch, 9)
    const snapshot = { ...calls }
    blocked(await getJson(path, cookie))
    assert.deepEqual(calls, snapshot)
  })

  test('an admitted token still permits booking, login, protected operations and logout when bootstrap is exhausted', async () => {
    let cookie = await bootstrap()
    for (let i = 1; i < 10; i++) await bootstrap()
    blocked(await getJson(path))
    const date = DateTime.now().setZone('America/Sao_Paulo').plus({ days: 1 }).startOf('day')
    const service = await Service.create({
      name: 'Corte R07',
      priceCents: 4500,
      durationMinutes: 60,
      isActive: true,
    })
    await WeeklyOpeningHour.create({
      weekday: date.weekday,
      isActive: true,
      opensAtMinute: 540,
      closesAtMinute: 660,
    })
    const booking = await write(
      '/api/bookings',
      {
        serviceIds: [service.id],
        reviewedServices: [
          {
            id: service.id,
            name: service.name,
            priceCents: service.priceCents,
            durationMinutes: service.durationMinutes,
          },
        ],
        localDate: date.toISODate(),
        startsAtMinute: 540,
        name: 'Cliente sintético R07',
        phone: '71999992345',
      },
      cookie
    )
    assert.equal(booking.response.status, 201)
    cookie = booking.cookie
    const user = await User.create({
      email: 'r07-admin@example.test',
      password: 'SyntheticPassword123',
      role: 'admin',
    })
    const login = await write(
      '/api/admin/login',
      { email: user.email, password: 'SyntheticPassword123' },
      cookie
    )
    assert.equal(login.response.status, 200)
    const authenticated = await getJson('/api/admin/me', login.cookie)
    assert.equal(authenticated.status, 200)
    const created = await write(
      '/api/admin/services',
      { name: 'Barba R07', priceCents: 2500, durationMinutes: 30 },
      login.cookie
    )
    assert.equal(created.response.status, 201)
    const logout = await write('/api/admin/logout', {}, created.cookie)
    assert.equal(logout.response.status, 200)
    const anonymous = await getJson('/api/admin/me', logout.cookie)
    assert.equal(anonymous.status, 401)
  })

  test('missing, incorrect and other-session tokens are rejected for public and administrative writes', async () => {
    const first = await bootstrap()
    const other = await bootstrap()
    for (const [method, url] of [
      ['POST', '/api/customers'],
      ['POST', '/api/admin/login'],
      ['PATCH', '/api/admin/services/1'],
    ] as const) {
      for (const xsrf of [undefined, 'incorrect-token', token(other)]) {
        const response = await fetch(`${baseUrl}${url}`, {
          method,
          headers: {
            'Content-Type': 'application/json',
            'Cookie': first,
            ...(xsrf ? { 'X-XSRF-TOKEN': xsrf } : {}),
          },
          body: '{}',
        })
        assert.equal(response.status, 403)
        assert.deepEqual(await response.json(), {
          code: 'E_BAD_CSRF_TOKEN',
          message: 'Token CSRF inválido ou expirado.',
        })
      }
    }
    assert.deepEqual(app.config.get('shield.csrf.methods'), ['POST', 'PUT', 'PATCH', 'DELETE'])
  })

  test('availability stays stateless with its independent 60-request quota after bootstrap refusal', async () => {
    for (let i = 0; i < 10; i++) await bootstrap()
    blocked(await getJson(path))
    const before = { ...calls }
    const sessions = await db.from('sessions').select('*')
    const localDate = DateTime.now().setZone('America/Sao_Paulo').toISODate()
    for (let i = 0; i < 60; i++) {
      const response = await getJson(`/api/availability?date=${localDate}`)
      assert.equal(response.status, 200)
      assert.equal(response.headers.has('set-cookie'), false)
    }
    const denied = await getJson(`/api/availability?date=${localDate}`)
    blocked(denied)
    assert.deepEqual(calls, before)
    assert.deepEqual(await db.from('sessions').select('*'), sessions)
    assert.equal(rateLimiter.size, 2)
  })
})
