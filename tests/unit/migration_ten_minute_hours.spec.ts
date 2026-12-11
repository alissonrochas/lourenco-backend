import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { test } from '@japa/runner'
import { Database } from '@adonisjs/lucid/database'
import { MigrationRunner } from '@adonisjs/lucid/migration'
import app from '@adonisjs/core/services/app'
import logger from '@adonisjs/core/services/logger'
import emitter from '@adonisjs/core/services/emitter'

const previous = [
  '1732333200000_create_customers_table',
  '1761885935168_create_users_table',
  '1763400000000_add_role_to_users',
  '1794952394110_create_sessions_table',
  '1795452000000_add_normalized_phone_to_customers',
  '1795564800000_create_services_table',
  '1795651200000_create_booking_schedule_tables',
  '1795737600000_create_calendar_exception_tables',
  '1795824000000_create_bookings_table',
]
const target = '1795996800000_allow_ten_minute_opening_hours'
const completion = '1796083200000_add_completed_at_utc_to_bookings'
const services = '1796256000000_allow_multiple_services_per_booking'
const tables = ['weekly_opening_hours', 'weekly_breaks', 'weekly_slot_blocks', 'bookings']
const createdAt = '2026-11-25 00:00:00'
const start = Date.UTC(2026, 11, 28, 12)
const booking = (id: number, minute: number) => ({
  id,
  customer_id: 1,
  service_id: 1,
  starts_at_utc: start + (minute - 540) * 60000,
  ends_at_utc: start + (minute - 480) * 60000,
  local_date: '2026-12-28',
  starts_at_minute: minute,
  status: 'confirmed',
  service_name_snapshot: 'Corte',
  service_price_cents_snapshot: 4500,
  created_at: createdAt,
  updated_at: createdAt,
})

async function createDatabase() {
  const directory = mkdtempSync(join(tmpdir(), 'lourenco-ten-minute-'))
  const migrations = join(directory, 'migrations')
  mkdirSync(migrations)
  writeFileSync(join(directory, 'package.json'), JSON.stringify({ type: 'module' }))
  const expose = (name: string) =>
    writeFileSync(
      join(migrations, `${name}.js`),
      `export { default } from ${JSON.stringify(import.meta.resolve(`#database/migrations/${name}`))}\n`
    )
  previous.forEach(expose)
  const database = new Database(
    {
      connection: 'ten_minute_test',
      connections: {
        ten_minute_test: {
          client: 'better-sqlite3',
          connection: { filename: join(directory, 'test.sqlite3') },
          useNullAsDefault: true,
          // A file URL, unlike a Windows path, is resolved correctly on every platform.
          migrations: { paths: [pathToFileURL(migrations).href], naturalSort: true },
          schemaGeneration: { enabled: false },
        },
      },
    },
    logger,
    emitter
  )
  const client = database.connection()
  const run = async (direction: 'up' | 'down') => {
    const runner = new MigrationRunner(
      database,
      app,
      direction === 'down' ? { direction, step: 1 } : { direction }
    )
    await runner.run()
    return runner
  }
  const enforced = async () => {
    const [row] = await client.rawQuery('PRAGMA foreign_keys')
    return row.foreign_keys === 1
  }
  const cleanup = async () => {
    await database.manager.closeAll()
    rmSync(directory, { recursive: true, force: true })
  }
  try {
    const initial = await run('up')
    assert.ifError(initial.error)
    assert.equal(Object.keys(initial.migratedFiles).length, previous.length)
    await client.table('customers').insert({
      id: 1,
      name: 'Cliente',
      phone: '71988880000',
      phone_normalized: '71988880000',
      created_at: createdAt,
    })
    await client.table('services').insert({
      id: 1,
      name: 'Corte',
      price_cents: 4500,
      duration_minutes: 45,
      is_active: 1,
      created_at: createdAt,
    })
    await client.table('weekly_opening_hours').insert({
      id: 1,
      weekday: 1,
      is_active: 1,
      opens_at_minute: 540,
      closes_at_minute: 1440,
      created_at: createdAt,
    })
    await client.table('weekly_breaks').insert({
      weekly_opening_hour_id: 1,
      starts_at_minute: 720,
      ends_at_minute: 780,
      created_at: createdAt,
    })
    await client
      .table('weekly_slot_blocks')
      .insert({ weekly_opening_hour_id: 1, starts_at_minute: 900, created_at: createdAt })
    await client.table('bookings').insert(booking(1, 540))
    await client.table('bookings').insert(booking(9, 600))
    await client.from('bookings').where('id', 9).delete()
    expose(target)
  } catch (error) {
    await cleanup()
    throw error
  }
  const state = async () => ({
    rows: await Promise.all(tables.map((table) => client.from(table).orderBy('id', 'asc'))),
    sequence: await client.from('sqlite_sequence').whereIn('name', tables).orderBy('name', 'asc'),
  })
  // Renaming a table only changes the quotes around its name.
  const schema = async () => {
    const rows = await client
      .from('sqlite_master')
      .whereIn('tbl_name', tables)
      .select('type', 'name', 'sql')
      .orderBy('name', 'asc')
    return rows.map((row) => ({ ...row, sql: row.sql?.replace(/[`"]/g, '') ?? null }))
  }
  return { client, run, cleanup, state, schema, enforced, expose }
}

test.group('ten-minute opening hours migration', () => {
  test('keeps every row, sequence, index and foreign key, and reverses exactly', async () => {
    const { client, run, cleanup, state, schema, enforced } = await createDatabase()
    try {
      const rows = await state()
      const before = await schema()
      const up = await run('up')
      assert.ifError(up.error)
      assert.deepEqual(await state(), rows)
      assert.ok(await enforced())
      assert.deepEqual(await client.rawQuery('PRAGMA foreign_key_check'), [])
      const indexes = (items: typeof before) => items.filter((item) => item.type === 'index')
      assert.deepEqual(indexes(await schema()), indexes(before))
      await assert.rejects(
        () => client.from('weekly_opening_hours').where('id', 1).delete().exec(),
        /FOREIGN KEY/
      )

      const down = await run('down')
      assert.ifError(down.error)
      assert.deepEqual(await state(), rows)
      assert.deepEqual(await schema(), before)
    } finally {
      await cleanup()
    }
  })

  test('the completion column is added after the rebuild and removed without other changes', async () => {
    const { client, run, cleanup, state, schema, expose } = await createDatabase()
    try {
      const first = await run('up')
      assert.ifError(first.error)
      const rows = await state()
      const before = await schema()
      expose(completion)
      const up = await run('up')
      assert.ifError(up.error)
      assert.equal(Object.keys(up.migratedFiles).length, 1)
      await client.from('bookings').update({ completed_at_utc: start - 1 })
      await assert.rejects(
        () => client.from('bookings').update({ completed_at_utc: 0 }).exec(),
        /bookings_completion_valid/
      )
      // A completed booking still occupies its time.
      await assert.rejects(
        () => client.table('bookings').insert(booking(20, 590)).exec(),
        /bookings_confirmed_overlap/
      )
      const down = await run('down')
      assert.ifError(down.error)
      assert.deepEqual(await state(), rows)
      assert.deepEqual(await schema(), before)
    } finally {
      await cleanup()
    }
  })

  test('several services keep every booking and trigger, and refuse a rollback that would lose data', async () => {
    const { client, run, cleanup, state, schema, enforced, expose } = await createDatabase()
    const countRows = async (table: string) => {
      const rows = await client.from(table)
      return rows.length
    }
    try {
      expose(completion)
      const first = await run('up')
      assert.ifError(first.error)
      await client.from('bookings').update({ completed_at_utc: start })
      const rows = await state()
      const before = await schema()
      expose(services)
      const up = await run('up')
      assert.ifError(up.error)
      assert.equal(Object.keys(up.migratedFiles).length, 1)
      assert.deepEqual(await state(), rows)
      assert.ok(await enforced())
      assert.deepEqual(await client.rawQuery('PRAGMA foreign_key_check'), [])
      const others = (items: typeof before) => items.filter((item) => item.type !== 'table')
      assert.deepEqual(others(await schema()), others(before))
      assert.deepEqual(await client.from('booking_services'), [
        {
          booking_id: 1,
          service_id: 1,
          position: 1,
          service_name_snapshot: 'Corte',
          price_cents_snapshot: 4500,
        },
      ])

      const down = await run('down')
      assert.ifError(down.error)
      assert.deepEqual(await state(), rows)
      assert.deepEqual(await schema(), before)

      const again = await run('up')
      assert.ifError(again.error)
      const lasting = (id: number, minute: number, minutes: number) => {
        const row = booking(id, minute)
        return { ...row, ends_at_utc: row.starts_at_utc + minutes * 60000 }
      }
      for (const minutes of [0, -30, 45, 1470])
        await assert.rejects(
          () =>
            client
              .table('bookings')
              .insert(lasting(20, 600, minutes))
              .exec(),
          /bookings_duration_valid/
        )
      await client.table('bookings').insert(lasting(20, 1410, 30))
      await client.table('bookings').insert(lasting(21, 600, 120))
      await assert.rejects(
        () =>
          client
            .table('bookings')
            .insert(lasting(22, 690, 30))
            .exec(),
        /bookings_confirmed_overlap/
      )
      const refused = await run('down')
      assert.match(String(refused.error), /CHECK constraint failed/)
      assert.equal(await countRows('bookings'), 3)
      assert.equal(await countRows('booking_services'), 1)
      assert.ok(await enforced())

      await client.from('bookings').where('id', '>', 1).delete()
      await client.table('services').insert({
        id: 2,
        name: 'Barba',
        price_cents: 3000,
        duration_minutes: 15,
        is_active: 1,
        created_at: createdAt,
      })
      await client.table('booking_services').insert({
        booking_id: 1,
        service_id: 2,
        position: 2,
        service_name_snapshot: 'Barba',
        price_cents_snapshot: 3000,
      })
      const several = await run('down')
      assert.match(String(several.error), /more than one service/)
      assert.equal(await countRows('booking_services'), 2)
    } finally {
      await cleanup()
    }
  })

  test('enforces the new times and overlaps, and refuses a rollback that would lose them', async () => {
    const { client, run, cleanup, state, schema, enforced } = await createDatabase()
    try {
      const up = await run('up')
      assert.ifError(up.error)
      const hours = (opens: number, closes: number) =>
        client
          .from('weekly_opening_hours')
          .where('id', 1)
          .update({ opens_at_minute: opens, closes_at_minute: closes })
          .exec()
      for (const [opens, closes] of [
        [555, 1080],
        [540, 1438],
        [1439, 1440],
        [550, 600],
      ])
        await assert.rejects(() => hours(opens, closes), /weekly_opening_hours_times_valid/)
      const pause = (starts: number, ends: number) =>
        client
          .from('weekly_breaks')
          .update({ starts_at_minute: starts, ends_at_minute: ends })
          .exec()
      for (const [starts, ends] of [
        [735, 780],
        [730, 775],
        [730, 730],
        [1430, 1439],
      ])
        await assert.rejects(() => pause(starts, ends), /weekly_breaks_times_valid/)
      await pause(1420, 1439)
      await pause(730, 740)
      await assert.rejects(
        () => client.from('weekly_slot_blocks').update({ starts_at_minute: 910 }).exec(),
        /weekly_slot_blocks_time_valid/
      )
      await hours(0, 1439)
      await hours(550, 1440)
      await assert.rejects(
        () => client.table('bookings').insert(booking(20, 605)).exec(),
        /bookings_local_minute_valid/
      )
      await assert.rejects(
        () => client.table('bookings').insert(booking(20, 590)).exec(),
        /bookings_confirmed_overlap/
      )
      await assert.rejects(() => client.table('bookings').insert(booking(20, 540)).exec(), /UNIQUE/)
      await client.table('bookings').insert(booking(20, 610))

      const rows = await state()
      const current = await schema()
      const down = await run('down')
      assert.match(String(down.error), /CHECK constraint failed/)
      assert.deepEqual(await state(), rows)
      assert.deepEqual(await schema(), current)
      assert.ok(await enforced())
    } finally {
      await cleanup()
    }
  })
})

test('all five PR22 migrations preserve a populated prior schema and reverse and reapply safely', async () => {
  const { client, run, cleanup, expose, enforced } = await createDatabase()
  const five = [
    '1795910400000_add_setup_completed_at_to_users',
    target,
    completion,
    '1796169600000_add_icon_to_services',
    services,
  ]
  try {
    await client.table('users').insert({
      id: 1,
      full_name: 'Administrador sintético',
      email: 'migration@example.test',
      password: 'synthetic-hash-not-a-credential',
      role: 'admin',
      created_at: createdAt,
    })
    await client.table('sessions').insert({
      id: 'synthetic-session',
      data: '{}',
      user_id: '1',
      expires_at: '2027-01-01 00:00:00',
    })
    await client.table('date_blocks').insert({
      local_date: '2026-12-29',
      is_blocked: 1,
      reason: 'Teste',
      created_at: createdAt,
    })
    await client.table('date_slot_blocks').insert({
      local_date: '2026-12-30',
      starts_at_minute: 540,
      is_blocked: 1,
      created_at: createdAt,
    })
    const preserved = [
      'customers',
      'users',
      'sessions',
      'services',
      ...tables,
      'date_blocks',
      'date_slot_blocks',
    ]
    const snapshot = async () =>
      Promise.all(preserved.map((table) => client.from(table).orderBy('id')))
    const before = await snapshot()
    five.forEach(expose)
    const up = await run('up')
    assert.ifError(up.error)
    assert.equal(Object.keys(up.migratedFiles).length, 5)
    const after = await snapshot()
    for (let i = 0; i < preserved.length; i++) {
      assert.equal(after[i].length, before[i].length)
      for (let j = 0; j < before[i].length; j++)
        for (const key of Object.keys(before[i][j]))
          assert.deepEqual(after[i][j][key], before[i][j][key])
    }
    assert.deepEqual(await client.from('booking_services'), [
      {
        booking_id: 1,
        service_id: 1,
        position: 1,
        service_name_snapshot: 'Corte',
        price_cents_snapshot: 4500,
      },
    ])
    assert.deepEqual(await client.rawQuery('PRAGMA foreign_key_check'), [])
    assert.ok(await enforced())
    for (let i = 0; i < five.length; i++) {
      const down = await run('down')
      assert.ifError(down.error)
      assert.equal(Object.keys(down.migratedFiles).length, 1)
    }
    assert.deepEqual(await snapshot(), before)
    assert.equal(await client.schema.hasTable('booking_services'), false)
    assert.deepEqual(await client.rawQuery('PRAGMA foreign_key_check'), [])
    const recovery = await run('up')
    assert.ifError(recovery.error)
    assert.equal(Object.keys(recovery.migratedFiles).length, 5)
    assert.deepEqual(await snapshot(), after)
    assert.ok(await enforced())
  } finally {
    await cleanup()
  }
})
