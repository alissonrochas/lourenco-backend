import { BaseSchema } from '@adonisjs/lucid/schema'

// A completed booking stays confirmed, so it keeps occupying its time under the
// existing unique index, overlap triggers and calendar protections.
export default class extends BaseSchema {
  async up() {
    this.schema.raw(`ALTER TABLE bookings ADD COLUMN completed_at_utc integer NULL
      CONSTRAINT bookings_completion_valid CHECK (completed_at_utc IS NULL
        OR (typeof(completed_at_utc) = 'integer' AND status = 'confirmed'
          AND completed_at_utc BETWEEN 1 AND 253402300799999))`)
  }

  async down() {
    this.schema.raw('ALTER TABLE bookings DROP COLUMN completed_at_utc')
  }
}
