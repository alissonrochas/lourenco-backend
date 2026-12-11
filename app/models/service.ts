import { BaseModel, column } from '@adonisjs/lucid/orm'
import { DateTime } from 'luxon'

export const serviceIcons = [
  'corte',
  'barba',
  'corte-barba',
  'sobrancelha',
  'acabamento',
  'hidratacao',
] as const
export type ServiceIcon = (typeof serviceIcons)[number]

export default class Service extends BaseModel {
  @column({ isPrimary: true })
  declare id: number

  @column()
  declare name: string

  @column()
  declare description: string | null

  /** The icon chosen in the panel, or null to use one that fits the name. */
  @column()
  declare icon: ServiceIcon | null

  @column()
  declare priceCents: number

  @column()
  declare durationMinutes: number

  @column({ consume: (value: number | boolean) => value === 1 || value === true })
  declare isActive: boolean

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime | null
}
