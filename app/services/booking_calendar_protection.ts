import type { DateTime } from 'luxon'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import Booking from '#models/booking'
import {
  CALENDAR_BLOCK_MINUTES,
  fitsCalendar,
  localWeekday,
  type AvailabilityRules,
} from '#services/booking_availability_engine'
import type { CalendarExceptionInput } from '#validators/calendar_exception'

export class BookingCalendarConflictError extends Error {}

// Called only after the caller has acquired the shared SQLite writer lock.
// Protect ongoing and future confirmed reservations; historical ones remain history.
export async function protectWeeklyBookings(
  client: TransactionClientContract,
  weekday: number,
  rules: AvailabilityRules,
  now: DateTime
) {
  const bookings = await Booking.query({ client })
    .where('status', 'confirmed')
    .where('endsAtUtc', '>', now.toMillis())
    .select(['localDate', 'startsAtMinute', 'startsAtUtc', 'endsAtUtc'])
  for (const booking of bookings) {
    if (localWeekday(booking.localDate) !== weekday) continue
    // Calendar eligibility only, including an ongoing booking. It must still fit the new
    // hours, but need not match the new start times: availability prevents overlaps.
    if (!fitsCalendar(booking.startsAtMinute, booking.endsAtMinute, rules))
      throw new BookingCalendarConflictError()
  }
}

export async function protectDateBookings(
  client: TransactionClientContract,
  input: CalendarExceptionInput,
  now: DateTime
) {
  const starts = (input.slotBlocks ?? [])
    .filter((slot) => slot.isBlocked)
    .map((slot) => slot.startsAtMinute)
  if (!input.dayBlock?.isBlocked && starts.length === 0) return
  const query = Booking.query({ client })
    .where('localDate', input.localDate)
    .where('status', 'confirmed')
    .where('endsAtUtc', '>', now.toMillis())
  const bookings = await query.select(['startsAtMinute', 'startsAtUtc', 'endsAtUtc'])
  if (
    bookings.some(
      (booking) =>
        input.dayBlock?.isBlocked ||
        starts.some(
          (start) =>
            booking.startsAtMinute < start + CALENDAR_BLOCK_MINUTES && booking.endsAtMinute > start
        )
    )
  )
    throw new BookingCalendarConflictError()
}
