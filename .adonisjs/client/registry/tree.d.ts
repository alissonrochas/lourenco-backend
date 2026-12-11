/* eslint-disable prettier/prettier */
import type { routes } from './index.ts'

export interface ApiDefinition {
  home: typeof routes['home']
  public: {
    bookingAvailability: typeof routes['public.bookingAvailability']
    csrfBootstrap: typeof routes['public.csrfBootstrap']
  }
  bookings: {
    store: typeof routes['bookings.store']
  }
  services: {
    index: typeof routes['services.index']
  }
  customers: {
    store: typeof routes['customers.store']
    lookup: typeof routes['customers.lookup']
    index: typeof routes['customers.index']
  }
  adminAuth: {
    login: typeof routes['admin_auth.login']
    logout: typeof routes['admin_auth.logout']
    me: typeof routes['admin_auth.me']
  }
  adminBookings: {
    index: typeof routes['admin_bookings.index']
    store: typeof routes['admin_bookings.store']
    cancel: typeof routes['admin_bookings.cancel']
    complete: typeof routes['admin_bookings.complete']
    reopen: typeof routes['admin_bookings.reopen']
  }
  adminCustomers: {
    store: typeof routes['admin_customers.store']
  }
  adminSetup: {
    complete: typeof routes['admin_setup.complete']
  }
  adminCalendarExceptions: {
    index: typeof routes['admin_calendar_exceptions.index']
    store: typeof routes['admin_calendar_exceptions.store']
  }
  adminBookingSettings: {
    index: typeof routes['admin_booking_settings.index']
    update: typeof routes['admin_booking_settings.update']
  }
  adminServices: {
    index: typeof routes['admin_services.index']
    show: typeof routes['admin_services.show']
    update: typeof routes['admin_services.update']
    destroy: typeof routes['admin_services.destroy']
    store: typeof routes['admin_services.store']
  }
  session: {
    create: typeof routes['session.create']
    store: typeof routes['session.store']
    destroy: typeof routes['session.destroy']
  }
  dashboard: typeof routes['dashboard']
}
