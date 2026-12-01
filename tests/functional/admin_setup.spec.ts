import assert from 'node:assert/strict'
import { test } from '@japa/runner'
import db from '@adonisjs/lucid/services/db'
import Service from '#models/service'
import WeeklyOpeningHour from '#models/weekly_opening_hour'
import User from '#models/user'
import { resetRateLimiter } from '#services/rate_limiter'
import { getJson, postJson } from '#tests/helpers/api_client'

type SessionPayload = { user: { setupCompleted: boolean } }

async function loginAdmin() {
  const user = await User.create({
    fullName: 'Administrador',
    email: 'admin-setup@example.test',
    password: 'TestPassword123',
    role: 'admin',
  })
  const { response, cookie } = await postJson('/api/admin/login', {
    email: user.email,
    password: 'TestPassword123',
  })
  assert.equal(response.status, 200)
  return { user, cookie, payload: (await response.json()) as SessionPayload }
}

async function setupCompleted(cookie: string) {
  const response = await getJson('/api/admin/me', cookie)
  assert.equal(response.status, 200)
  return ((await response.json()) as SessionPayload).user.setupCompleted
}

async function clearWeek() {
  // Other suites may leave children, which the foreign keys protect.
  for (const table of ['weekly_slot_blocks', 'weekly_breaks', 'weekly_opening_hours']) {
    await db.from(table).delete()
  }
}

function createService(isActive = true) {
  return Service.create({ name: 'Corte', priceCents: 4500, durationMinutes: 45, isActive })
}

test.group('administrator first-access setup', (group) => {
  group.each.setup(async () => {
    const connection = db.getRawConnection('sqlite')?.config
    assert.equal(
      (connection as { connection: { filename: string } }).connection.filename,
      ':memory:'
    )
    resetRateLimiter()
    await Service.query().delete()
    await clearWeek()
    await User.query().delete()
    await WeeklyOpeningHour.create({
      weekday: 1,
      isActive: true,
      opensAtMinute: 540,
      closesAtMinute: 1080,
    })
  })
  group.teardown(async () => {
    await clearWeek()
  })

  test('it stays pending after creating services until explicitly completed', async () => {
    const { user, cookie, payload } = await loginAdmin()
    assert.equal(payload.user.setupCompleted, false)
    await createService()
    assert.equal(await setupCompleted(cookie), false)

    const { response } = await postJson('/api/admin/setup/complete', {}, cookie)
    assert.equal(response.status, 200)
    assert.equal(((await response.json()) as SessionPayload).user.setupCompleted, true)
    assert.equal(await setupCompleted(cookie), true)

    await user.refresh()
    assert.ok(user.setupCompletedAt)
    // Saving the completion must not rehash or replace the password.
    const login = await postJson('/api/admin/login', {
      email: user.email,
      password: 'TestPassword123',
    })
    assert.equal(login.response.status, 200)
    assert.equal(((await login.response.json()) as SessionPayload).user.setupCompleted, true)
  })

  for (const scenario of ['no service', 'only inactive services'] as const) {
    test(`it refuses completion with ${scenario}`, async () => {
      const { cookie } = await loginAdmin()
      if (scenario === 'only inactive services') await createService(false)
      const { response } = await postJson('/api/admin/setup/complete', {}, cookie)
      assert.equal(response.status, 409)
      assert.deepEqual(await response.json(), {
        message: 'Cadastre pelo menos um serviço ativo para concluir a configuração.',
      })
      assert.equal(await setupCompleted(cookie), false)
    })
  }

  for (const scenario of ['no configured day', 'only closed days'] as const) {
    test(`it refuses completion with ${scenario}`, async () => {
      const { cookie } = await loginAdmin()
      await createService()
      if (scenario === 'no configured day') await clearWeek()
      else await WeeklyOpeningHour.query().update({ isActive: false })
      const { response } = await postJson('/api/admin/setup/complete', {}, cookie)
      assert.equal(response.status, 409)
      assert.deepEqual(await response.json(), {
        message: 'Defina pelo menos um dia de atendimento para concluir a configuração.',
      })
      assert.equal(await setupCompleted(cookie), false)
    })
  }

  test('it keeps the first completion when repeated, even without services', async () => {
    const { user, cookie } = await loginAdmin()
    await createService()
    const first = await postJson('/api/admin/setup/complete', {}, cookie)
    assert.equal(first.response.status, 200)
    await user.refresh()
    const completedAt = user.setupCompletedAt!.toMillis()

    await Service.query().delete()
    const repeated = await postJson('/api/admin/setup/complete', {}, first.cookie)
    assert.equal(repeated.response.status, 200)
    await user.refresh()
    assert.equal(user.setupCompletedAt!.toMillis(), completedAt)
  })

  test('it denies visitors and users who lost the administrative role', async () => {
    const anonymous = await postJson('/api/admin/setup/complete', {})
    assert.equal(anonymous.response.status, 401)

    const { user, cookie } = await loginAdmin()
    await createService()
    user.role = 'user'
    await user.save()
    const revoked = await postJson('/api/admin/setup/complete', {}, cookie)
    assert.equal(revoked.response.status, 403)
    await user.refresh()
    assert.equal(user.setupCompletedAt, null)
  })
})
