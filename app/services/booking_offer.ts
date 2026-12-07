import type Service from '#models/service'
import type { CreateBookingInput } from '#validators/booking'

export class BookingOfferChangedError extends Error {}

/** These are comparison values, never the authority for booking prices or snapshots. */
export function assertReviewedOffer(input: CreateBookingInput, services: Service[]) {
  if (
    input.reviewedServices.length !== input.serviceIds.length ||
    services.length !== input.serviceIds.length ||
    input.reviewedServices.some((reviewed, index) => {
      const service = services[index]
      return (
        reviewed.id !== input.serviceIds[index] ||
        reviewed.id !== service.id ||
        reviewed.name !== service.name ||
        reviewed.priceCents !== service.priceCents ||
        reviewed.durationMinutes !== service.durationMinutes
      )
    })
  )
    throw new BookingOfferChangedError()
}
