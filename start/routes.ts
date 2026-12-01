/*
|--------------------------------------------------------------------------
| Routes file
|--------------------------------------------------------------------------
|
| The routes file is used for defining the HTTP routes.
|
*/

import { middleware } from '#start/kernel'
import { CSRF_BOOTSTRAP_ROUTE } from '#middleware/csrf_bootstrap_rate_limit_middleware'
import { PUBLIC_AVAILABILITY_ROUTE } from '#middleware/availability_state_middleware'
import { controllers } from '#generated/controllers'
import router from '@adonisjs/core/services/router'

router.on('/').renderInertia('home', {}).as('home')

router
  .get('/api/availability', [() => import('#controllers/availability_controller'), 'index'])
  .as(PUBLIC_AVAILABILITY_ROUTE)
  .use(middleware.availabilityRateLimit())

router
  .post('/api/bookings', [() => import('#controllers/bookings_controller'), 'store'])
  .use(middleware.bookingRateLimit())

router.get('/api/services', [() => import('#controllers/services_controller'), 'index'])

router
  .post('/api/customers', [() => import('#controllers/customers_controller'), 'store'])
  .use(middleware.customerRateLimit())

router
  .post('/api/customers/lookup', [() => import('#controllers/customers_controller'), 'lookup'])
  .use(middleware.customerLookupRateLimit())

router
  .get('/api/customers', [() => import('#controllers/customers_controller'), 'index'])
  .use(middleware.adminAuth())

router
  .post('/api/admin/login', [() => import('#controllers/admin_auth_controller'), 'login'])
  .use(middleware.loginRateLimit())

router
  .group(() => {
    router.post('/api/admin/logout', [() => import('#controllers/admin_auth_controller'), 'logout'])
    router.get('/api/admin/bookings', [
      () => import('#controllers/admin_bookings_controller'),
      'index',
    ])
    router.post('/api/admin/bookings', [
      () => import('#controllers/admin_bookings_controller'),
      'store',
    ])
    router.post('/api/admin/customers', [
      () => import('#controllers/admin_customers_controller'),
      'store',
    ])
    router.post('/api/admin/bookings/:id/cancel', [
      () => import('#controllers/admin_bookings_controller'),
      'cancel',
    ])
    router.post('/api/admin/bookings/:id/complete', [
      () => import('#controllers/admin_bookings_controller'),
      'complete',
    ])
    router.post('/api/admin/bookings/:id/reopen', [
      () => import('#controllers/admin_bookings_controller'),
      'reopen',
    ])
    router.get('/api/admin/me', [() => import('#controllers/admin_auth_controller'), 'me'])
    router.post('/api/admin/setup/complete', [
      () => import('#controllers/admin_setup_controller'),
      'complete',
    ])
    router.get('/api/admin/calendar-exceptions', [
      () => import('#controllers/admin_calendar_exceptions_controller'),
      'index',
    ])
    router.post('/api/admin/calendar-exceptions', [
      () => import('#controllers/admin_calendar_exceptions_controller'),
      'store',
    ])
    router.get('/api/admin/booking-settings', [
      () => import('#controllers/admin_booking_settings_controller'),
      'index',
    ])
    router.patch('/api/admin/booking-settings', [
      () => import('#controllers/admin_booking_settings_controller'),
      'update',
    ])
    router.get('/api/admin/services', [
      () => import('#controllers/admin_services_controller'),
      'index',
    ])
    router.get('/api/admin/services/:id', [
      () => import('#controllers/admin_services_controller'),
      'show',
    ])
    router.patch('/api/admin/services/:id', [
      () => import('#controllers/admin_services_controller'),
      'update',
    ])
    router.delete('/api/admin/services/:id', [
      () => import('#controllers/admin_services_controller'),
      'destroy',
    ])
    router.post('/api/admin/services', [
      () => import('#controllers/admin_services_controller'),
      'store',
    ])
  })
  .use(middleware.adminAuth())

router
  .group(() => {
    router.get('login', [controllers.Session, 'create'])
    router.post('login', [controllers.Session, 'store']).use(middleware.loginRateLimit())
  })
  .use(middleware.guest())

router
  .group(() => {
    router.on('/dashboard').renderInertia('dashboard', {}).as('dashboard')
    router.post('logout', [controllers.Session, 'destroy'])
  })
  .use(middleware.adminAuth())

router.get('/api/csrf', ({ response }) => response.json({ ok: true })).as(CSRF_BOOTSTRAP_ROUTE)
