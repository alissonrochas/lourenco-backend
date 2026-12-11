import vine from '@vinejs/vine'
import { MAX_BOOKING_SERVICES } from '#services/booking_services'
import { isLocalCalendarDate } from '#services/calendar_exception_rules'

const realDate = vine.createRule((value, _options, field) => {
  if (!isLocalCalendarDate(value)) field.report('Data local inválida.', 'localDate', field)
})
export const availabilityKeys = ['date', 'serviceIds']
const idList = /^[1-9][0-9]{0,14}(,[1-9][0-9]{0,14})*$/
const serviceList = vine.createRule((value, _options, field) => {
  const ids = typeof value === 'string' && idList.test(value) ? value.split(',') : []
  if (ids.length === 0 || ids.length > MAX_BOOKING_SERVICES || new Set(ids).size !== ids.length)
    field.report('Serviços inválidos.', 'serviceIds', field)
})
const queryShape = vine.createRule((value, _options, field) => {
  if (
    Object.keys(value as Record<string, unknown>).some((key) => !availabilityKeys.includes(key))
  ) {
    field.report('Parâmetro desconhecido.', 'availabilityQuery', field)
  }
})
export const publicAvailabilityValidator = vine.create(
  vine
    .object({
      date: vine.string().use(realDate()),
      /** The chosen services, separated by commas. */
      serviceIds: vine.string().use(serviceList()).optional(),
    })
    .use(queryShape())
)
