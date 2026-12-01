import { logHttpFailure } from '#services/safe_http_logging'
import { BookingHorizonError, horizonResponse } from '#services/public_booking_policy'
import { inject } from '@adonisjs/core'
import type { HttpContext } from '@adonisjs/core/http'
import { errors } from '@vinejs/vine'
import BookingAvailabilityService from '#services/booking_availability_service'
import { InvalidAvailabilityInputError } from '#services/booking_availability_engine'
import { BookingServiceUnavailableError } from '#services/booking_services'
import { availabilityKeys, publicAvailabilityValidator } from '#validators/booking_availability'
import PublicAvailabilityTransformer from '#transformers/public_availability_transformer'

@inject()
export default class AvailabilityController {
  constructor(private availability: BookingAvailabilityService) {}

  async index(ctx: HttpContext) {
    ctx.response.header('Cache-Control', 'no-store')
    // Reject repeated keys before query-parser normalization, even identical ones.
    const query = new URLSearchParams(ctx.request.parsedUrl.query)
    if (
      query.getAll('date').length !== 1 ||
      query.getAll('serviceIds').length > 1 ||
      [...query.keys()].some((key) => !availabilityKeys.includes(key))
    ) {
      return ctx.response.unprocessableEntity({
        message: 'Informe uma única data válida no formato YYYY-MM-DD e até 10 serviços.',
      })
    }
    try {
      const input = await ctx.request.validateUsing(publicAvailabilityValidator, {
        // `request.qs()` would turn "1,2" into an array.
        data: Object.fromEntries(query),
      })
      const result = await this.availability.calculatePublic(
        input.date,
        input.serviceIds?.split(',').map(Number)
      )
      return await ctx.serialize(PublicAvailabilityTransformer.transform(result))
    } catch (error) {
      if (error instanceof BookingHorizonError)
        return ctx.response.unprocessableEntity(horizonResponse(error))
      if (error instanceof BookingServiceUnavailableError)
        return ctx.response.unprocessableEntity({
          code: 'BOOKING_SERVICE_UNAVAILABLE',
          message: 'Um dos serviços escolhidos não está mais disponível. Escolha novamente.',
        })
      if (
        error instanceof errors.E_VALIDATION_ERROR ||
        error instanceof InvalidAvailabilityInputError
      ) {
        return ctx.response.unprocessableEntity({
          message: 'Informe uma única data válida no formato YYYY-MM-DD e até 10 serviços.',
        })
      }
      logHttpFailure(ctx, error, 'availability_failure')
      return ctx.response.serviceUnavailable({
        message: 'Não foi possível consultar os horários. Tente novamente.',
      })
    }
  }
}
