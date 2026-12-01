import { DateTime } from 'luxon'
import db from '@adonisjs/lucid/services/db'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import WeeklyOpeningHour from '#models/weekly_opening_hour'
import WeeklyBreak from '#models/weekly_break'
import WeeklySlotBlock from '#models/weekly_slot_block'
import Booking from '#models/booking'
import { findBookableServices, totalMinutes } from '#services/booking_services'
import PublicBookingPolicy from '#services/public_booking_policy'
import DateBlock from '#models/date_block'
import DateSlotBlock from '#models/date_slot_block'
import {
  calculateBookingAvailability,
  localWeekday,
  validateAvailabilityInput,
  type AvailabilityRules,
} from '#services/booking_availability_engine'

type TransactionSource = {
  transaction<T>(callback: (trx: TransactionClientContract) => Promise<T>): Promise<T>
}
export type AvailabilityOptions = {
  now?: DateTime
  client?: TransactionClientContract
  /** The total of the chosen services. One slot when omitted. */
  serviceMinutes?: number
}

export default class BookingAvailabilityService {
  constructor(
    private database: TransactionSource = db,
    private clock: () => DateTime = () => DateTime.utc()
  ) {}

  /** Public admission boundary; internal callers retain unrestricted calendar reads. */
  async calculatePublic(localDate: string, serviceIds: number[] = []) {
    const now = this.clock()
    const policy = new PublicBookingPolicy().assertDate(localDate, now)
    const result =
      serviceIds.length === 0
        ? await this.calculate(localDate, { now })
        : await this.database.transaction(async (client) => {
            const services = await findBookableServices(serviceIds, client)
            return this.calculate(localDate, {
              now,
              client,
              serviceMinutes: totalMinutes(services),
            })
          })
    return { ...result, policy }
  }

  async calculate(localDate: string, options: AvailabilityOptions = {}) {
    const now = options.now ?? this.clock()
    validateAvailabilityInput(localDate, now)
    const read = async (client: TransactionClientContract) => {
      const weekly = await WeeklyOpeningHour.query({ client })
        .where('weekday', localWeekday(localDate))
        .select(['id', 'isActive', 'opensAtMinute', 'closesAtMinute'])
        .first()
      const rules: AvailabilityRules = {
        weekly,
        breaks: [],
        weeklySlotBlocks: [],
        dateBlocked: false,
        dateSlotBlocks: [],
      }
      if (!weekly?.isActive || weekly.opensAtMinute === null || weekly.closesAtMinute === null)
        return calculateBookingAvailability(localDate, rules, now, options.serviceMinutes)
      const dateBlock = await DateBlock.query({ client })
        .where('localDate', localDate)
        .where('isBlocked', true)
        .select('id')
        .first()
      rules.dateBlocked = dateBlock !== null
      if (!rules.dateBlocked) {
        rules.breaks = await WeeklyBreak.query({ client })
          .where('weeklyOpeningHourId', weekly.id)
          .where('isActive', true)
          .select(['startsAtMinute', 'endsAtMinute', 'isActive'])
        rules.weeklySlotBlocks = await WeeklySlotBlock.query({ client })
          .where('weeklyOpeningHourId', weekly.id)
          .where('isBlocked', true)
          .select(['startsAtMinute', 'isBlocked'])
        rules.dateSlotBlocks = await DateSlotBlock.query({ client })
          .where('localDate', localDate)
          .where('isBlocked', true)
          .select(['startsAtMinute', 'isBlocked'])
      }
      const result = calculateBookingAvailability(localDate, rules, now, options.serviceMinutes)
      if (result.slots.length === 0) return result
      // Calendar and occupancy share the same snapshot, including uncommitted writes.
      // Select only UTC limits (no identity, customer, audit or administrative fields).
      // Compare whole intervals: bookings made before the opening time changed may
      // start at other minutes, and an appointment may take several slots.
      const candidates = result.slots.map((slot) => ({
        slot,
        start: DateTime.fromISO(slot.startsAtUtc).toMillis(),
        end: DateTime.fromISO(slot.endsAtUtc).toMillis(),
      }))
      const occupied = await Booking.query({ client })
        .where('status', 'confirmed')
        .where('startsAtUtc', '<', candidates[candidates.length - 1].end)
        .where('endsAtUtc', '>', candidates[0].start)
        .select(['startsAtUtc', 'endsAtUtc'])
      return {
        ...result,
        slots: candidates
          .filter(
            ({ start, end }) =>
              !occupied.some((booking) => booking.startsAtUtc < end && booking.endsAtUtc > start)
          )
          .map(({ slot }) => slot),
      }
    }
    // An external transaction is neither committed nor rolled back by this service.
    return options.client ? read(options.client) : this.database.transaction(read)
  }
}
