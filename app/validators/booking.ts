import vine from '@vinejs/vine'
import type { Infer } from '@vinejs/vine/types'
import { SCHEDULE_STEP_MINUTES } from '#services/booking_availability_engine'
import { MAX_BOOKING_SERVICES } from '#services/booking_services'
import { isLocalCalendarDate } from '#services/calendar_exception_rules'
import { isValidPhone } from '#services/phone'

const realDate = vine.createRule((value, _options, field) => {
  if (!isLocalCalendarDate(value)) field.report('Data local inválida.', 'localDate', field)
})
const scheduleStep = vine.createRule((value, _options, field) => {
  if (typeof value !== 'number' || value % SCHEDULE_STEP_MINUTES !== 0)
    field.report('Informe um horário válido.', 'scheduleStep', field)
})
const phone = vine.createRule((value, _options, field) => {
  if (typeof value !== 'string' || !isValidPhone(value))
    field.report('Telefone inválido.', 'phone', field)
})
const shape = vine.createRule((value, allowed: string[], field) => {
  if (Object.keys(value as object).some((key) => !allowed.includes(key)))
    field.report('Campos não permitidos.', 'bookingShape', field)
})

const id = () => vine.number({ strict: true }).withoutDecimals().min(1).max(Number.MAX_SAFE_INTEGER)
const choice = () => ({
  serviceIds: vine.array(id()).minLength(1).maxLength(MAX_BOOKING_SERVICES).distinct(),
  localDate: vine.string().use(realDate()),
  startsAtMinute: vine
    .number({ strict: true })
    .withoutDecimals()
    .min(0)
    .max(1410)
    .use(scheduleStep()),
})

export const createBookingValidator = vine.create(
  vine
    .object({
      ...choice(),
      reviewedServices: vine
        .array(
          vine
            .object({
              id: id(),
              name: vine.string().minLength(2).maxLength(120),
              priceCents: vine
                .number({ strict: true })
                .withoutDecimals()
                .min(0)
                .max(Number.MAX_SAFE_INTEGER),
              durationMinutes: vine.number({ strict: true }).withoutDecimals().min(5).max(480),
            })
            .use(shape(['id', 'name', 'priceCents', 'durationMinutes']))
        )
        .minLength(1)
        .maxLength(MAX_BOOKING_SERVICES),
      name: vine.string().trim().minLength(2).maxLength(120),
      phone: vine
        .string()
        .trim()
        .minLength(8)
        .maxLength(30)
        .regex(/^[0-9()+\-\s]+$/)
        .use(phone()),
    })
    .use(shape(['serviceIds', 'reviewedServices', 'localDate', 'startsAtMinute', 'name', 'phone']))
)
export type CreateBookingInput = Infer<typeof createBookingValidator>

/** The panel books for a customer that is already registered. */
export const createAdminBookingValidator = vine.create(
  vine
    .object({ ...choice(), customerId: id() })
    .use(shape(['serviceIds', 'localDate', 'startsAtMinute', 'customerId']))
)
export type CreateAdminBookingInput = Infer<typeof createAdminBookingValidator>
