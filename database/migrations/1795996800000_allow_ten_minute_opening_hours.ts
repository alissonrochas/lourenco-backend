import { BaseSchema } from '@adonisjs/lucid/schema'
import type { QueryClientContract } from '@adonisjs/lucid/types/database'
import { apply, type Change } from '#database/rebuild_tables'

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
    this.defer((db) =>
      apply(
        db as QueryClientContract,
        changes.map(({ table, from, to }) => ({ table, from: to, to: from })),
        async (trx) => {
          await trx.rawQuery('DROP TRIGGER bookings_no_overlap_insert')
          await trx.rawQuery('DROP TRIGGER bookings_no_overlap_update')
        }
      )
    )
  }
}
