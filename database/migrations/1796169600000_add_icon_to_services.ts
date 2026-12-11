import { BaseSchema } from '@adonisjs/lucid/schema'

// Without a chosen icon, the panel suggests one from the service name.
export default class extends BaseSchema {
  async up() {
    this.schema.raw(`ALTER TABLE services ADD COLUMN icon text NULL
      CONSTRAINT services_icon_valid CHECK (icon IS NULL OR icon IN
        ('corte', 'barba', 'corte-barba', 'sobrancelha', 'acabamento', 'hidratacao'))`)
  }

  async down() {
    this.schema.raw('ALTER TABLE services DROP COLUMN icon')
  }
}
