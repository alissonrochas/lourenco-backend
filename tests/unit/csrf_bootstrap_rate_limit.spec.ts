import assert from 'node:assert/strict'
import { IncomingMessage } from 'node:http'
import { Socket } from 'node:net'
import { test } from '@japa/runner'
import { HttpContextFactory, RequestFactory, RouterFactory } from '@adonisjs/core/factories/http'
import CsrfBootstrapRateLimitMiddleware, {
  CSRF_BOOTSTRAP_ROUTE,
  isCsrfBootstrap,
} from '#middleware/csrf_bootstrap_rate_limit_middleware'
import {
  checkRateLimit,
  rateLimiter,
  RATE_LIMITER_CAPACITY,
  resetRateLimiter,
} from '#services/rate_limiter'

function context(method = 'GET', pattern = '/api/csrf', name = CSRF_BOOTSTRAP_ROUTE) {
  const router = new RouterFactory().create()
  router.get(pattern, () => {}).as(name)
  router.commit()
  const matched = router.match(pattern, 'GET', false)
  assert.ok(matched)
  const ctx = new HttpContextFactory().merge({ method, url: pattern }).create()
  ctx.route = matched.route
  return ctx
}

test.group('pre-session CSRF bootstrap limiter', () => {
  test('matches only the named GET/HEAD route, never writes, prefixes or administrative routes', () => {
    for (const [method, path, name, expected] of [
      ['GET', '/api/csrf', CSRF_BOOTSTRAP_ROUTE, true],
      ['HEAD', '/api/csrf', CSRF_BOOTSTRAP_ROUTE, true],
      ['POST', '/api/csrf', CSRF_BOOTSTRAP_ROUTE, false],
      ['PUT', '/api/csrf', CSRF_BOOTSTRAP_ROUTE, false],
      ['PATCH', '/api/csrf', CSRF_BOOTSTRAP_ROUTE, false],
      ['DELETE', '/api/csrf', CSRF_BOOTSTRAP_ROUTE, false],
      ['GET', '/api/csrf-extra', CSRF_BOOTSTRAP_ROUTE, false],
      ['GET', '/api/csrf/extra', CSRF_BOOTSTRAP_ROUTE, false],
      ['GET', '/api/admin/csrf', CSRF_BOOTSTRAP_ROUTE, false],
      ['GET', '/api/csrf', 'other.route', false],
    ] as const)
      assert.equal(isCsrfBootstrap(context(method, path, name)), expected)
    assert.equal(isCsrfBootstrap(new HttpContextFactory().create()), false)
  })

  test('rotating forwarded headers or cookie values from an untrusted peer cannot create new budgets', async () => {
    resetRateLimiter()
    try {
      let allowed = 0
      for (let i = 0; i < 20; i++) {
        const socket = new Socket()
        Object.defineProperty(socket, 'remoteAddress', { value: '203.0.113.7' })
        const native = new IncomingMessage(socket)
        native.url = '/api/csrf'
        native.method = 'GET'
        native.headers = {
          'x-forwarded-for': `198.51.100.${i}`,
          'x-real-ip': `192.0.2.${i}`,
          'cookie': `adonis-session=forged-${i}`,
        }
        try {
          const request = new RequestFactory()
            .merge({ req: native, config: { trustProxy: (address) => address === '127.0.0.1' } })
            .create()
          assert.equal(request.ip(), '203.0.113.7')
          const ctx = new HttpContextFactory().merge({ request }).create()
          ctx.route = context().route
          await new CsrfBootstrapRateLimitMiddleware().handle(ctx, async () => {
            allowed++
          })
          if (i >= 10) {
            assert.equal(ctx.response.getStatus(), 429)
            assert.ok(Number(ctx.response.getHeader('Retry-After')) > 0)
          }
        } finally {
          socket.destroy()
        }
      }
      assert.equal(allowed, 10)
      assert.equal(rateLimiter.size, 1)
    } finally {
      resetRateLimiter()
    }
  })

  test('counts each admitted request once and renews the window at its boundary', async () => {
    const original = Date.now
    let now = 0
    Date.now = () => now
    resetRateLimiter()
    try {
      let allowed = 0
      const middleware = new CsrfBootstrapRateLimitMiddleware()
      for (let i = 0; i < 10; i++)
        await middleware.handle(context(), async () => {
          allowed++
        })
      assert.equal(allowed, 10)
      now = 59_500
      const denied = context()
      await middleware.handle(denied, async () => {
        allowed++
      })
      assert.equal(denied.response.getStatus(), 429)
      assert.equal(Number(denied.response.getHeader('Retry-After')), 1)
      now = 60_000
      await middleware.handle(context(), async () => {
        allowed++
      })
      assert.equal(allowed, 11)
      assert.equal(rateLimiter.size, 1)
      await middleware.handle(context('POST'), async () => {
        allowed++
      })
      assert.equal(allowed, 12)
      assert.equal(rateLimiter.size, 1)
    } finally {
      Date.now = original
      resetRateLimiter()
    }
  })

  test('fails closed at shared capacity without removing existing counters', async () => {
    resetRateLimiter()
    try {
      for (let i = 0; i < RATE_LIMITER_CAPACITY; i++) checkRateLimit(`r07-existing:${i}`, 2, 60_000)
      const ctx = context()
      let reachedSession = false
      await new CsrfBootstrapRateLimitMiddleware().handle(ctx, async () => {
        reachedSession = true
      })
      assert.equal(reachedSession, false)
      assert.equal(ctx.response.getStatus(), 429)
      assert.ok(Number(ctx.response.getHeader('Retry-After')) > 0)
      assert.equal(rateLimiter.size, RATE_LIMITER_CAPACITY)
      assert.equal(checkRateLimit('r07-existing:0', 2, 60_000).remaining, 0)
      assert.equal(checkRateLimit('r07-existing:0', 2, 60_000).allowed, false)
    } finally {
      resetRateLimiter()
    }
  })
})
