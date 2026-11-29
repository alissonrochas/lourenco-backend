import type { HttpContext } from '@adonisjs/core/http'
import type { NextFn } from '@adonisjs/core/types/http'
import { checkRateLimit } from '#services/rate_limiter'
import { noStore } from '#services/http_response_policy'

export const CSRF_BOOTSTRAP_ROUTE = 'public.csrfBootstrap'
export const CSRF_BOOTSTRAP_LIMIT = 10
export const CSRF_BOOTSTRAP_WINDOW_MS = 60_000

export function isCsrfBootstrap(ctx: HttpContext) {
  // Route matching precedes router middleware. HEAD uses the same GET handler.
  return (
    ['GET', 'HEAD'].includes(ctx.request.method()) &&
    ctx.route?.name === CSRF_BOOTSTRAP_ROUTE &&
    ctx.route.pattern === '/api/csrf'
  )
}

export default class CsrfBootstrapRateLimitMiddleware {
  async handle(ctx: HttpContext, next: NextFn) {
    if (!isCsrfBootstrap(ctx)) return next()
    noStore(ctx)
    // No cookie-based exemption: signed but expired/deleted session IDs are not proof
    // of a live session. Even rejected requests must never initialize the store.
    const result = checkRateLimit(
      `csrf-bootstrap-ip:${ctx.request.ip()}`,
      CSRF_BOOTSTRAP_LIMIT,
      CSRF_BOOTSTRAP_WINDOW_MS
    )
    if (!result.allowed) {
      ctx.response.header('Retry-After', String(result.retryAfterSeconds))
      return ctx.response.tooManyRequests({
        message: 'Muitas solicitações de proteção CSRF. Aguarde antes de tentar novamente.',
      })
    }
    return next()
  }
}
