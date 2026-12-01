import Customer from '#models/customer'
import { isValidPhone, normalizePhone } from '#services/phone'
import { createCustomerValidator } from '#validators/customer'
import type { HttpContext } from '@adonisjs/core/http'
import { errors } from '@vinejs/vine'

export default class AdminCustomersController {
  /** Unlike the public registration, it tells an administrator that the phone is in use. */
  async store(ctx: HttpContext) {
    ctx.response.header('Cache-Control', 'no-store')
    let payload
    try {
      payload = await ctx.request.validateUsing(createCustomerValidator)
    } catch (error) {
      if (!(error instanceof errors.E_VALIDATION_ERROR)) throw error
      return ctx.response.unprocessableEntity({ message: 'Informe um nome e um telefone válidos.' })
    }
    if (!isValidPhone(payload.phone))
      return ctx.response.unprocessableEntity({
        message: 'Informe um telefone válido com 10 a 15 dígitos.',
      })

    const phone = normalizePhone(payload.phone)
    // The original phone index also covers legacy rows without a normalized phone.
    const registered = () =>
      Customer.query().where('phoneNormalized', phone).orWhere('phone', phone).first()
    const refuse = (customer: Customer) =>
      ctx.response.conflict({ message: `Este telefone já está cadastrado para ${customer.name}.` })

    const existing = await registered()
    if (existing) return refuse(existing)
    try {
      const { id, name } = await Customer.create({
        name: payload.name,
        phone,
        phoneNormalized: phone,
      })
      return ctx.response.created({ data: { id, name, phone } })
    } catch (error) {
      // Another request may have registered this phone after the check.
      const duplicate =
        (error as { code?: string })?.code === 'SQLITE_CONSTRAINT_UNIQUE' && (await registered())
      if (!duplicate) throw error
      return refuse(duplicate)
    }
  }
}
