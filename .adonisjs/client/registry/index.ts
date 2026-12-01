/* eslint-disable prettier/prettier */
import type { AdonisEndpoint } from '@tuyau/core/types'
import type { Registry } from './schema.d.ts'
import type { ApiDefinition } from './tree.d.ts'

export type { Route, Path } from './schema.d.ts'

const placeholder: any = {}

const routes = {
  'home': {
    methods: ["GET","HEAD"],
    pattern: '/',
    tokens: [[0,"/"]],
    types: placeholder as Registry['home']['types'],
  },
  'public.bookingAvailability': {
    methods: ["GET","HEAD"],
    pattern: '/api/availability',
    tokens: [[0,"api"],[0,"availability"]],
    types: placeholder as Registry['public.bookingAvailability']['types'],
  },
  'bookings.store': {
    methods: ["POST"],
    pattern: '/api/bookings',
    tokens: [[0,"api"],[0,"bookings"]],
    types: placeholder as Registry['bookings.store']['types'],
  },
  'services.index': {
    methods: ["GET","HEAD"],
    pattern: '/api/services',
    tokens: [[0,"api"],[0,"services"]],
    types: placeholder as Registry['services.index']['types'],
  },
  'customers.store': {
    methods: ["POST"],
    pattern: '/api/customers',
    tokens: [[0,"api"],[0,"customers"]],
    types: placeholder as Registry['customers.store']['types'],
  },
  'customers.lookup': {
    methods: ["POST"],
    pattern: '/api/customers/lookup',
    tokens: [[0,"api"],[0,"customers"],[0,"lookup"]],
    types: placeholder as Registry['customers.lookup']['types'],
  },
  'customers.index': {
    methods: ["GET","HEAD"],
    pattern: '/api/customers',
    tokens: [[0,"api"],[0,"customers"]],
    types: placeholder as Registry['customers.index']['types'],
  },
  'admin_auth.login': {
    methods: ["POST"],
    pattern: '/api/admin/login',
    tokens: [[0,"api"],[0,"admin"],[0,"login"]],
    types: placeholder as Registry['admin_auth.login']['types'],
  },
  'admin_auth.logout': {
    methods: ["POST"],
    pattern: '/api/admin/logout',
    tokens: [[0,"api"],[0,"admin"],[0,"logout"]],
    types: placeholder as Registry['admin_auth.logout']['types'],
  },
  'admin_bookings.index': {
    methods: ["GET","HEAD"],
    pattern: '/api/admin/bookings',
    tokens: [[0,"api"],[0,"admin"],[0,"bookings"]],
    types: placeholder as Registry['admin_bookings.index']['types'],
  },
  'admin_bookings.store': {
    methods: ["POST"],
    pattern: '/api/admin/bookings',
    tokens: [[0,"api"],[0,"admin"],[0,"bookings"]],
    types: placeholder as Registry['admin_bookings.store']['types'],
  },
  'admin_customers.store': {
    methods: ["POST"],
    pattern: '/api/admin/customers',
    tokens: [[0,"api"],[0,"admin"],[0,"customers"]],
    types: placeholder as Registry['admin_customers.store']['types'],
  },
  'admin_bookings.cancel': {
    methods: ["POST"],
    pattern: '/api/admin/bookings/:id/cancel',
    tokens: [[0,"api"],[0,"admin"],[0,"bookings"],[1,"id"],[0,"cancel"]],
    types: placeholder as Registry['admin_bookings.cancel']['types'],
  },
  'admin_bookings.complete': {
    methods: ["POST"],
    pattern: '/api/admin/bookings/:id/complete',
    tokens: [[0,"api"],[0,"admin"],[0,"bookings"],[1,"id"],[0,"complete"]],
    types: placeholder as Registry['admin_bookings.complete']['types'],
  },
  'admin_bookings.reopen': {
    methods: ["POST"],
    pattern: '/api/admin/bookings/:id/reopen',
    tokens: [[0,"api"],[0,"admin"],[0,"bookings"],[1,"id"],[0,"reopen"]],
    types: placeholder as Registry['admin_bookings.reopen']['types'],
  },
  'admin_auth.me': {
    methods: ["GET","HEAD"],
    pattern: '/api/admin/me',
    tokens: [[0,"api"],[0,"admin"],[0,"me"]],
    types: placeholder as Registry['admin_auth.me']['types'],
  },
  'admin_setup.complete': {
    methods: ["POST"],
    pattern: '/api/admin/setup/complete',
    tokens: [[0,"api"],[0,"admin"],[0,"setup"],[0,"complete"]],
    types: placeholder as Registry['admin_setup.complete']['types'],
  },
  'admin_calendar_exceptions.index': {
    methods: ["GET","HEAD"],
    pattern: '/api/admin/calendar-exceptions',
    tokens: [[0,"api"],[0,"admin"],[0,"calendar-exceptions"]],
    types: placeholder as Registry['admin_calendar_exceptions.index']['types'],
  },
  'admin_calendar_exceptions.store': {
    methods: ["POST"],
    pattern: '/api/admin/calendar-exceptions',
    tokens: [[0,"api"],[0,"admin"],[0,"calendar-exceptions"]],
    types: placeholder as Registry['admin_calendar_exceptions.store']['types'],
  },
  'admin_booking_settings.index': {
    methods: ["GET","HEAD"],
    pattern: '/api/admin/booking-settings',
    tokens: [[0,"api"],[0,"admin"],[0,"booking-settings"]],
    types: placeholder as Registry['admin_booking_settings.index']['types'],
  },
  'admin_booking_settings.update': {
    methods: ["PATCH"],
    pattern: '/api/admin/booking-settings',
    tokens: [[0,"api"],[0,"admin"],[0,"booking-settings"]],
    types: placeholder as Registry['admin_booking_settings.update']['types'],
  },
  'admin_services.index': {
    methods: ["GET","HEAD"],
    pattern: '/api/admin/services',
    tokens: [[0,"api"],[0,"admin"],[0,"services"]],
    types: placeholder as Registry['admin_services.index']['types'],
  },
  'admin_services.show': {
    methods: ["GET","HEAD"],
    pattern: '/api/admin/services/:id',
    tokens: [[0,"api"],[0,"admin"],[0,"services"],[1,"id"]],
    types: placeholder as Registry['admin_services.show']['types'],
  },
  'admin_services.update': {
    methods: ["PATCH"],
    pattern: '/api/admin/services/:id',
    tokens: [[0,"api"],[0,"admin"],[0,"services"],[1,"id"]],
    types: placeholder as Registry['admin_services.update']['types'],
  },
  'admin_services.destroy': {
    methods: ["DELETE"],
    pattern: '/api/admin/services/:id',
    tokens: [[0,"api"],[0,"admin"],[0,"services"],[1,"id"]],
    types: placeholder as Registry['admin_services.destroy']['types'],
  },
  'admin_services.store': {
    methods: ["POST"],
    pattern: '/api/admin/services',
    tokens: [[0,"api"],[0,"admin"],[0,"services"]],
    types: placeholder as Registry['admin_services.store']['types'],
  },
  'session.create': {
    methods: ["GET","HEAD"],
    pattern: '/login',
    tokens: [[0,"login"]],
    types: placeholder as Registry['session.create']['types'],
  },
  'session.store': {
    methods: ["POST"],
    pattern: '/login',
    tokens: [[0,"login"]],
    types: placeholder as Registry['session.store']['types'],
  },
  'dashboard': {
    methods: ["GET","HEAD"],
    pattern: '/dashboard',
    tokens: [[0,"dashboard"]],
    types: placeholder as Registry['dashboard']['types'],
  },
  'session.destroy': {
    methods: ["POST"],
    pattern: '/logout',
    tokens: [[0,"logout"]],
    types: placeholder as Registry['session.destroy']['types'],
  },
  'public.csrfBootstrap': {
    methods: ["GET","HEAD"],
    pattern: '/api/csrf',
    tokens: [[0,"api"],[0,"csrf"]],
    types: placeholder as Registry['public.csrfBootstrap']['types'],
  },
} as const satisfies Record<string, AdonisEndpoint>

export { routes }

export const registry = {
  routes,
  $tree: {} as ApiDefinition,
}

declare module '@tuyau/core/types' {
  export interface UserRegistry {
    routes: typeof routes
    $tree: ApiDefinition
  }
}
