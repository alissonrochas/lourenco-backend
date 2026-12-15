import assert from 'node:assert/strict'
import { test } from '@japa/runner'
import db from '@adonisjs/lucid/services/db'
import { getJson } from '#tests/helpers/api_client'

async function sessionCount() {
  const row = await db.from('sessions').count('* as total').first()
  return Number(row.total)
}

test('health reads the migrated database without cookies or session persistence', async () => {
  const count = sessionCount
  const before = await count()
  for (let i = 0; i < 3; i++) {
    const response = await getJson('/healthz')
    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), { status: 'ok' })
    assert.equal(response.headers.get('cache-control'), 'no-store')
    assert.equal(response.headers.has('set-cookie'), false)
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff')
  }
  assert.equal(await count(), before)
})

test('health failure is controlled and remains stateless', async () => {
  const before = await sessionCount()
  await db.rawQuery('ALTER TABLE booking_settings RENAME TO booking_settings_health_test')
  try {
    const response = await getJson('/healthz')
    assert.equal(response.status, 503)
    assert.deepEqual(await response.json(), { status: 'unavailable' })
    assert.equal(response.headers.has('set-cookie'), false)
    assert.equal(response.headers.get('cache-control'), 'no-store')
    assert.equal(await sessionCount(), before)
  } finally {
    await db.rawQuery('ALTER TABLE booking_settings_health_test RENAME TO booking_settings')
  }
})

test('health exception cannot match lookalikes, query strings or writes', async () => {
  for (const path of ['/healthz-more', '/healthz?probe=1', '/api/healthz']) {
    const response = await getJson(path)
    assert.notEqual(response.status, 200)
  }
  const { baseUrl } = await import('#tests/helpers/api_client')
  const response = await fetch(`${baseUrl}/healthz`, { method: 'POST', redirect: 'manual' })
  assert.notEqual(response.status, 200)
})
