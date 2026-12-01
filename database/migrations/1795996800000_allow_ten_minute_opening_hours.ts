import { BaseSchema } from '@adonisjs/lucid/schema'
import type { QueryClientContract, TransactionClientContract } from '@adonisjs/lucid/types/database'

type Change = { table: string; from: string; to: string }

const changes: Change[] = [
  {
    table: 'weekly_opening_hours',
    from: 'AND opens_at_minute % 60 = 0 AND closes_at_minute % 60 = 0\n          AND opens_at_minute < closes_at_minute',
    // 1439 (23:59) is the only closing time outside the ten-minute grid.
    to: 'AND opens_at_minute % 10 = 0 AND (closes_at_minute % 10 = 0 OR closes_at_minute = 1439)\n          AND closes_at_minute - opens_at_minute >= 60',
  },
  {
    table: 'weekly_breaks',
    from: 'AND starts_at_minute BETWEEN 0 AND 1380 AND ends_at_minute BETWEEN 60 AND 1440\n        AND starts_at_minute % 60 = 0 AND ends_at_minute % 60 = 0\n        AND starts_at_minute < ends_at_minute',
    to: 'AND starts_at_minute BETWEEN 0 AND 1430 AND ends_at_minute BETWEEN 10 AND 1440\n        AND starts_at_minute % 10 = 0 AND (ends_at_minute % 10 = 0 OR ends_at_minute = 1439)\n        AND ends_at_minute - starts_at_minute >= 10',
  },
  {
    table: 'bookings',
    from: 'starts_at_minute BETWEEN 0 AND 1380 AND starts_at_minute % 60 = 0',
    to: 'starts_at_minute BETWEEN 0 AND 1380 AND starts_at_minute % 10 = 0',
  },
]

// The partial unique index only refuses identical starts. Starts may now differ by
// ten minutes, so the database itself must also refuse partial overlaps. AFTER
// triggers let the unique index keep reporting identical starts first.
const overlap = (name: string, event: string) => `CREATE TRIGGER ${name}
AFTER ${event} ON bookings WHEN NEW.status = 'confirmed' AND EXISTS (
  SELECT 1 FROM bookings WHERE id != NEW.id AND status = 'confirmed'
    AND starts_at_utc < NEW.ends_at_utc AND ends_at_utc > NEW.starts_at_utc
)
BEGIN SELECT RAISE(ABORT, 'bookings_confirmed_overlap'); END`

// SQLite cannot alter a CHECK. Rebuild from the stored definition, so every other
// column, constraint, foreign key and index stays exactly as it was.
async function rebuild(trx: TransactionClientContract, { table, from, to }: Change) {
  const objects = await trx
    .from('sqlite_master')
    .where('tbl_name', table)
    .whereNotNull('sql')
    .select('type', 'sql')
  const definition = String(objects.find((item) => item.type === 'table')?.sql).replace(
    /\r\n/g,
    '\n'
  )
  const temporary = `${table}_rebuild`
  const header = new RegExp(`^CREATE TABLE [\`"]?${table}[\`"]?`)
  if (!header.test(definition) || definition.split(from).length !== 2)
    throw new Error(`Unexpected definition for ${table}; nothing was changed.`)

  // Keep AUTOINCREMENT from reusing the ids of deleted rows.
  const sequence = await trx.from('sqlite_sequence').where('name', table).first()
  await trx.rawQuery(
    definition.replace(header, () => `CREATE TABLE \`${temporary}\``).replace(from, () => to)
  )
  // Rows the target rules reject abort here and roll everything back.
  await trx.rawQuery(`INSERT INTO ${temporary} SELECT * FROM ${table}`)
  await trx.rawQuery(`DROP TABLE ${table}`)
  await trx.rawQuery(`ALTER TABLE ${temporary} RENAME TO ${table}`)
  for (const item of objects) if (item.type === 'index') await trx.rawQuery(item.sql)
  if (sequence) {
    await trx.from('sqlite_sequence').where('name', table).delete()
    await trx.table('sqlite_sequence').insert({ name: table, seq: sequence.seq })
  }
}

async function apply(
  db: QueryClientContract,
  list: Change[],
  after?: (trx: TransactionClientContract) => Promise<void>
) {
  const [{ foreign_keys: enforced }] = await db.rawQuery('PRAGMA foreign_keys')
  // Dropping a parent table trips RESTRICT, and this PRAGMA is ignored inside a
  // transaction. That is why Lucid's own transaction is disabled below.
  await db.rawQuery('PRAGMA foreign_keys = OFF')
  try {
    await db.transaction(async (trx) => {
      for (const change of list) await rebuild(trx, change)
      if (after) await after(trx)
      const broken = await trx.rawQuery('PRAGMA foreign_key_check')
      if (broken.length > 0) throw new Error('Foreign key check failed; nothing was changed.')
    })
  } finally {
    if (enforced) await db.rawQuery('PRAGMA foreign_keys = ON')
  }
}

export default class extends BaseSchema {
  static disableTransactions = true

  async up() {
    this.defer((db) =>
      apply(db as QueryClientContract, changes, async (trx) => {
        await trx.rawQuery(overlap('bookings_no_overlap_insert', 'INSERT'))
        await trx.rawQuery(
          overlap('bookings_no_overlap_update', 'UPDATE OF starts_at_utc, ends_at_utc, status')
        )
      })
    )
  }

  async down() {
    // Fails without losing data while any row still uses a ten-minute time.
    // Dropping the bookings table also drops its overlap triggers.
    this.defer((db) =>
      apply(
        db as QueryClientContract,
        changes.map(({ table, from, to }) => ({ table, from: to, to: from }))
      )
    )
  }
}
