import { internalServerError } from '#services/http_response_policy'
import { logHttpFailure } from '#services/safe_http_logging'
import { inject } from '@adonisjs/core'
import type { HttpContext } from '@adonisjs/core/http'
import { errors } from '@vinejs/vine'
import AdminBookingService, {
  AdminBookingConflictError,
  AdminBookingForbiddenError,
  AdminBookingNotFoundError,
} from '#services/admin_booking_service'
import BookingCreationService, {
  BookingCustomerNotFoundError,
  BookingSlotUnavailableError,
} from '#services/booking_creation_service'
import {
  BookingServiceUnavailableError,
  BookingTotalPriceInvalidError,
} from '#services/booking_services'
import { BookingHorizonError, horizonResponse } from '#services/public_booking_policy'
import { createAdminBookingValidator } from '#validators/booking'
import AdminBookingTransformer from '#transformers/admin_booking_transformer'
import {
  adminBookingsQueryValidator,
  adminBookingIdValidator,
  cancelBookingValidator,
} from '#validators/admin_booking'

@inject()
export default class AdminBookingsController {
  constructor(
    private service: AdminBookingService,
    private creation: BookingCreationService
  ) {}

  private failure(ctx: HttpContext, error: unknown) {
    if (error instanceof errors.E_VALIDATION_ERROR)
      return ctx.response.unprocessableEntity({
        message: 'Intervalo, identificador ou motivo inválido.',
      })
    if (error instanceof AdminBookingNotFoundError)
      return ctx.response.notFound({ message: 'Reserva não encontrada.' })
    if (error instanceof AdminBookingForbiddenError)
      return ctx.response.forbidden({ message: 'Acesso permitido apenas para administradores.' })
    if (error instanceof AdminBookingConflictError)
      return ctx.response.conflict({
        message: 'O estado atual da reserva não permite esta ação. Atualize a agenda.',
      })
    const code = (error as { code?: string })?.code ?? ''
    if (
      code.startsWith('SQLITE_BUSY') ||
      code.startsWith('SQLITE_LOCKED') ||
      code === 'E_UNABLE_TO_ACQUIRE_CONNECTION'
    )
      return ctx.response.serviceUnavailable({
        message: 'Gestão de reservas temporariamente indisponível. Tente novamente.',
      })
    if (code.startsWith('SQLITE_CONSTRAINT'))
      return ctx.response.conflict({
        message: 'Conflito ao atualizar a reserva. Recarregue e tente novamente.',
      })
    // Do not log SQL, bindings, phone numbers or cancellation reasons.
    logHttpFailure(ctx, error, 'admin_booking_failure')
    return ctx.response.internalServerError(internalServerError)
  }

  async index(ctx: HttpContext) {
    ctx.response.header('Cache-Control', 'no-store')
    try {
      const raw = new URLSearchParams(ctx.request.parsedUrl.query)
      const allowed = ['from', 'to', 'page', 'perPage']
      if ([...raw.keys()].some((key) => !allowed.includes(key) || raw.getAll(key).length !== 1))
        return ctx.response.unprocessableEntity({
          message: 'Intervalo, identificador ou motivo inválido.',
        })
      const input = await ctx.request.validateUsing(adminBookingsQueryValidator, {
        data: ctx.request.qs(),
      })
      const result = await this.service.list(input)
      const payload = await ctx.serialize(AdminBookingTransformer.transform(result.bookings))
      return ctx.response.ok({ ...payload, meta: result.meta })
    } catch (error) {
      return this.failure(ctx, error)
    }
  }

  async store(ctx: HttpContext) {
    ctx.response.header('Cache-Control', 'no-store')
    try {
      const input = await ctx.request.validateUsing(createAdminBookingValidator, {
        data: ctx.request.body(),
      })
      const booking = await this.creation.createForCustomer(input, ctx.auth.use('web').user!.id)
      ctx.response.status(201)
      return await ctx.serialize(AdminBookingTransformer.transform(booking))
    } catch (error) {
      if (error instanceof BookingTotalPriceInvalidError)
        return ctx.response.unprocessableEntity({
          code: 'BOOKING_TOTAL_PRICE_INVALID',
          message: 'O valor total dos serviços excede o limite permitido. Revise a seleção.',
        })
      if (error instanceof BookingHorizonError)
        return ctx.response.unprocessableEntity(horizonResponse(error))
      if (
        error instanceof errors.E_VALIDATION_ERROR ||
        error instanceof BookingServiceUnavailableError
      )
        return ctx.response.unprocessableEntity({
          message: 'Dados inválidos ou serviço indisponível.',
        })
      if (error instanceof BookingCustomerNotFoundError)
        return ctx.response.notFound({ message: 'Cliente não encontrado.' })
      const code = (error as { code?: string })?.code
      if (
        error instanceof BookingSlotUnavailableError ||
        code === 'SQLITE_CONSTRAINT_UNIQUE' ||
        code === 'SQLITE_CONSTRAINT_TRIGGER'
      )
        return ctx.response.conflict({
          message: 'Este horário não está mais disponível. Escolha outro.',
        })
      return this.failure(ctx, error)
    }
  }

  async cancel(ctx: HttpContext) {
    ctx.response.header('Cache-Control', 'no-store')
    try {
      const params = await adminBookingIdValidator.validate({ id: ctx.params.id })
      const input = await ctx.request.validateUsing(cancelBookingValidator, {
        data: ctx.request.body(),
      })
      const booking = await this.service.cancel(
        Number(params.id),
        input.reason,
        ctx.auth.use('web').user!.id
      )
      return await ctx.serialize(AdminBookingTransformer.transform(booking))
    } catch (error) {
      return this.failure(ctx, error)
    }
  }

  private async changeCompletion(ctx: HttpContext, action: 'complete' | 'reopen') {
    ctx.response.header('Cache-Control', 'no-store')
    try {
      const params = await adminBookingIdValidator.validate({ id: ctx.params.id })
      const booking = await this.service[action](Number(params.id), ctx.auth.use('web').user!.id)
      return await ctx.serialize(AdminBookingTransformer.transform(booking))
    } catch (error) {
      return this.failure(ctx, error)
    }
  }

  complete(ctx: HttpContext) {
    return this.changeCompletion(ctx, 'complete')
  }

  reopen(ctx: HttpContext) {
    return this.changeCompletion(ctx, 'reopen')
  }
}
