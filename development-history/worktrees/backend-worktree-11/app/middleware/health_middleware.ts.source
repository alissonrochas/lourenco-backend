import type { HttpContext } from '@adonisjs/core/http'
import type { NextFn } from '@adonisjs/core/types/http'
import db from '@adonisjs/lucid/services/db'
import { logHttpFailure } from '#services/safe_http_logging'

/** Exact operational endpoint, before router/session/Shield; never handles writes. */
export default class HealthMiddleware {
  async handle(ctx: HttpContext, next: NextFn) {
    if (ctx.request.method() !== 'GET' || ctx.request.url(true) !== '/healthz') return next()
    ctx.response.header('Cache-Control', 'no-store')
    ctx.response.header('X-Content-Type-Options', 'nosniff')
    ctx.response.header('X-Frame-Options', 'DENY')
    try {
      // Read a core table: a reachable but unmigrated database is not ready.
      await db.from('booking_settings').select('id').limit(1)
      return ctx.response.ok({ status: 'ok' })
    } catch (error) {
      logHttpFailure(ctx, error)
      return ctx.response.serviceUnavailable({ status: 'unavailable' })
    }
  }
}
