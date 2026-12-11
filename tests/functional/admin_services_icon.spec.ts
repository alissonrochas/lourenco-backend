import assert from 'node:assert/strict'
import { test } from '@japa/runner'
import db from '@adonisjs/lucid/services/db'
import Service, { serviceIcons } from '#models/service'
import User from '#models/user'
import { resetRateLimiter } from '#services/rate_limiter'
import { patchJson, postJson } from '#tests/helpers/api_client'

const path = '/api/admin/services'
const data = { name: 'Corte', priceCents: 4500, durationMinutes: 45 }

async function cleanup() {
  for (const table of ['bookings', 'services', 'users']) await db.from(table).delete()
}

test.group('administrative service icon', (group) => {
  let cookie: string
  group.each.setup(async () => {
    const config = db.getRawConnection('sqlite')?.config
    assert.equal((config as { connection: { filename: string } }).connection.filename, ':memory:')
    resetRateLimiter()
    await cleanup()
    const credentials = { email: 'service-icon@example.test', password: 'TestPassword123' }
    await User.create({ ...credentials, role: 'admin' })
    const login = await postJson('/api/admin/login', credentials)
    assert.equal(login.response.status, 200)
    cookie = login.cookie
    return cleanup
  })

  test('creation saves every available icon, or none when it is omitted or null', async () => {
    for (const icon of [...serviceIcons, null, undefined]) {
      const { response } = await postJson(path, { ...data, icon }, cookie)
      assert.equal(response.status, 201)
      const body = (await response.json()) as { data: { id: number; icon: string | null } }
      assert.equal(body.data.icon, icon ?? null)
      const saved = await Service.findOrFail(body.data.id)
      assert.equal(saved.icon, icon ?? null)
    }
  })

  test('PATCH changes only the icon, keeps it when omitted and clears it with null', async () => {
    const service = await Service.create(data)
    for (const [input, expected] of [
      [{ icon: 'barba' }, 'barba'],
      [{ name: 'Outro nome' }, 'barba'],
      [{ icon: null }, null],
    ] as const) {
      const { response } = await patchJson(`${path}/${service.id}`, input, cookie)
      assert.equal(response.status, 200)
      await service.refresh()
      assert.equal(service.icon, expected)
      assert.equal(service.priceCents, 4500)
    }
    assert.equal(service.name, 'Outro nome')
  })

  test('unknown icons are refused by the API and by the database', async () => {
    const service = await Service.create({ ...data, icon: 'corte' })
    for (const icon of ['navalha', 'CORTE', 1, ['corte']]) {
      const created = await postJson(path, { ...data, icon }, cookie)
      assert.equal(created.response.status, 422)
      const { response } = await patchJson(`${path}/${service.id}`, { icon }, cookie)
      assert.equal(response.status, 422)
    }
    await assert.rejects(
      async () => db.from('services').where('id', service.id).update({ icon: 'navalha' }),
      /services_icon_valid/
    )
    const rows = await db.from('services').select('icon')
    assert.deepEqual(rows, [{ icon: 'corte' }])
  })
})
