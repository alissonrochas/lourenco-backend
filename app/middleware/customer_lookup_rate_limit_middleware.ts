import type { HttpContext } from '@adonisjs/core/http'
import type { NextFn } from '@adonisjs/core/types/http'
import { checkRateLimit } from '#services/rate_limiter'

/** Stricter than the other public routes: each answer may reveal a customer's name. */
export default class CustomerLookupRateLimitMiddleware {
  async handle(ctx: HttpContext, next: NextFn) {
    ctx.response.header('Cache-Control', 'no-store')
    const result = checkRateLimit(`customer-lookup-ip:${ctx.request.ip()}`, 20, 10 * 60 * 1000)
    if (!result.allowed) {
      ctx.response.header('Retry-After', String(result.retryAfterSeconds))
      return ctx.response.tooManyRequests({
        message: 'Muitas consultas. Aguarde antes de tentar novamente.',
      })
    }
    return next()
  }
}
