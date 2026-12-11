import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import Service from '#models/service'

export const MAX_BOOKING_SERVICES = 10

export class BookingServiceUnavailableError extends Error {}
export class BookingTotalPriceInvalidError extends Error {}

/** The chosen services in their given order. Every one must exist and be active. */
export async function findBookableServices(ids: number[], client: TransactionClientContract) {
  const found = await Service.query({ client }).whereIn('id', ids).where('isActive', true)
  const services = ids.flatMap((id) => found.find((service) => service.id === id) ?? [])
  if (services.length === 0 || found.length !== ids.length)
    throw new BookingServiceUnavailableError()
  return services
}

export function totalMinutes(services: Service[]) {
  return services.reduce((total, service) => total + service.durationMinutes, 0)
}

/** Check before adding: every accepted total remains an exact SQLite/JSON integer. */
export function totalPriceCents(services: ReadonlyArray<Pick<Service, 'priceCents'>>) {
  let total = 0
  for (const { priceCents } of services) {
    if (
      !Number.isSafeInteger(priceCents) ||
      priceCents < 0 ||
      priceCents > Number.MAX_SAFE_INTEGER - total
    )
      throw new BookingTotalPriceInvalidError()
    total += priceCents
  }
  return total
}
