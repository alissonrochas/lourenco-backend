import { DateTime } from 'luxon'
import db from '@adonisjs/lucid/services/db'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import Booking from '#models/booking'
import User from '#models/user'
import type { AdminBookingsQuery } from '#validators/admin_booking'

export class AdminBookingNotFoundError extends Error {}
export class AdminBookingConflictError extends Error {}
export class AdminBookingForbiddenError extends Error {}

type TransactionSource = {
  transaction<T>(callback: (client: TransactionClientContract) => Promise<T>): Promise<T>
}
export default class AdminBookingService {
  constructor(
    private database: TransactionSource = db,
    private clock: () => DateTime = () => DateTime.utc()
  ) {}

  list(input: AdminBookingsQuery) {
    return this.database.transaction(async (client) => {
      const page = Number(input.page ?? 1)
      const perPage = Number(input.perPage ?? 50)
      const count = await client
        .from('bookings')
        .whereBetween('local_date', [input.from, input.to])
        .count('* as total')
        .first()
      const total = Number(count.total)
      const bookings = await Booking.query({ client })
        .whereBetween('localDate', [input.from, input.to])
        .orderBy('startsAtUtc', 'asc')
        .orderBy('id', 'asc')
        .offset((page - 1) * perPage)
        .limit(perPage)
        .preload('customer', (query) => query.select(['id', 'name', 'phone']))
      return {
        bookings,
        meta: { page, perPage, total, lastPage: Math.max(1, Math.ceil(total / perPage)) },
      }
    })
  }

  /** Runs a change to one booking under the writer lock and current authority. */
  private change(
    id: number,
    administratorId: number,
    apply: (booking: Booking, now: number) => void
  ) {
    return this.database.transaction(async (client) => {
      // Same SQLite writer serialization as booking creation and calendar edits.
      await client.from('booking_settings').where('id', 1).update({ id: 1 })
      // Recheck current authority under the writer lock, not an ID supplied by the body.
      const administrator = await User.query({ client })
        .where('id', administratorId)
        .where('role', 'admin')
        .select('id')
        .first()
      if (!administrator) throw new AdminBookingForbiddenError()
      const booking = await Booking.query({ client })
        .where('id', id)
        .preload('customer', (query) => query.select(['id', 'name', 'phone']))
        .first()
      if (!booking) throw new AdminBookingNotFoundError()
      const now = this.clock()
      if (!now.isValid) throw new Error('Invalid booking clock')
      apply(booking, now.toMillis())
      // Without changes nothing is written, so a valid retry keeps the first audit.
      await booking.save()
      return booking
    })
  }

  /** Any pending booking can be cancelled, including a no-show after its start. */
  cancel(id: number, reason: string, administratorId: number) {
    return this.change(id, administratorId, (booking, now) => {
      if (booking.status === 'cancelled') return
      if (booking.completedAtUtc) throw new AdminBookingConflictError()
      booking.merge({
        status: 'cancelled',
        cancelledAtUtc: now,
        cancelledByUserId: administratorId,
        cancellationReason: reason,
      })
    })
  }

  /** Any pending booking can be completed, even before its start. */
  complete(id: number, administratorId: number) {
    return this.change(id, administratorId, (booking, now) => {
      if (booking.completedAtUtc) return
      if (booking.status !== 'confirmed') throw new AdminBookingConflictError()
      booking.completedAtUtc = now
    })
  }

  /** Undoes a completion, returning the booking to pending. */
  reopen(id: number, administratorId: number) {
    return this.change(id, administratorId, (booking) => {
      if (booking.status !== 'confirmed') throw new AdminBookingConflictError()
      if (booking.completedAtUtc) booking.completedAtUtc = null
    })
  }
}
