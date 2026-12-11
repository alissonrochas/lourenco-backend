import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  async up() {
    this.schema.alterTable('users', (table) => {
      // Null means the administrator has not finished the first-access setup.
      table.timestamp('setup_completed_at').nullable()
    })
  }

  async down() {
    // Native DROP COLUMN: rebuilding users would conflict with bookings' foreign key.
    this.schema.raw('ALTER TABLE users DROP COLUMN setup_completed_at')
  }
}
