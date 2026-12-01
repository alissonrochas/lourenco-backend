import { BaseSchema } from '@adonisjs/lucid/schema'
import type { QueryClientContract } from '@adonisjs/lucid/types/database'
import { apply, type Change } from '#database/rebuild_tables'

const changes: Change[] = [
  {
    table: 'bookings',
    from: 'ends_at_utc - starts_at_utc = 3600000',
    to: '(ends_at_utc - starts_at_utc) % 1800000 = 0 AND ends_at_utc - starts_at_utc <= 86400000',
  },
  {
    table: 'bookings',
    from: 'starts_at_minute BETWEEN 0 AND 1380 AND',
    to: 'starts_at_minute BETWEEN 0 AND 1410 AND',
  },
  {
    // The names of up to ten services, joined.
    table: 'bookings',
    from: 'length(trim(service_name_snapshot)) BETWEEN 2 AND 120',
    to: 'length(trim(service_name_snapshot)) BETWEEN 2 AND 1300',
  },
]

// bookings keeps the first service, the joined names and the total price. This table
// keeps every service, so none that was booked can be deleted.
export default class extends BaseSchema {
  static disableTransactions = true

  async up() {
    this.defer((db) =>
      apply(db as QueryClientContract, changes, async (trx) => {
        await trx.rawQuery(`CREATE TABLE booking_services (
          booking_id integer NOT NULL REFERENCES bookings(id) ON DELETE CASCADE ON UPDATE RESTRICT,
          service_id integer NOT NULL REFERENCES services(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
          position integer NOT NULL CONSTRAINT booking_services_position_valid
            CHECK (typeof(position) = 'integer' AND position BETWEEN 1 AND 10),
          service_name_snapshot varchar(120) NOT NULL,
          price_cents_snapshot integer NOT NULL CONSTRAINT booking_services_price_valid
            CHECK (typeof(price_cents_snapshot) = 'integer' AND price_cents_snapshot >= 0),
          PRIMARY KEY (booking_id, service_id),
          UNIQUE (booking_id, position)
        )`)
        await trx.rawQuery(
          'CREATE INDEX booking_services_service_id_index ON booking_services (service_id)'
        )
        await trx.rawQuery(`INSERT INTO booking_services
          SELECT id, service_id, 1, service_name_snapshot, service_price_cents_snapshot FROM bookings`)
      })
    )
  }

  async down() {
    this.defer(async (db) => {
      const several = await db.from('booking_services').where('position', '>', 1).first()
      if (several) throw new Error('Some bookings have more than one service; nothing was changed.')
      // Fails without losing data while any booking does not last 60 minutes.
      await apply(
        db as QueryClientContract,
        changes.map(({ table, from, to }) => ({ table, from: to, to: from })),
        async (trx) => {
          await trx.rawQuery('DROP TABLE booking_services')
        }
      )
    })
  }
}
