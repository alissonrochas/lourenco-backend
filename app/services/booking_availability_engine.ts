import { DateTime } from 'luxon'
import { calendarDayNumber, isLocalCalendarDate } from '#services/calendar_exception_rules'

export const BOOKING_TIMEZONE = 'America/Sao_Paulo' as const
/** Appointments start every 30 minutes and take as many of these slots as they need. */
export const BOOKING_SLOT_MINUTES = 30 as const
/** Manual blocks cover a full hour, and a day opens for at least one. */
export const CALENDAR_BLOCK_MINUTES = 60 as const
/** Opening hours, breaks and booking starts sit on a ten-minute grid. */
export const SCHEDULE_STEP_MINUTES = 10 as const
/** 23:59, the only end time outside the grid. 1440 (24:00) also stays valid. */
export const LAST_MINUTE = 1439 as const

function validRange(start: number, end: number, minimum: number) {
  return (
    Number.isInteger(start) &&
    Number.isInteger(end) &&
    start >= 0 &&
    end <= 1440 &&
    end - start >= minimum &&
    start % SCHEDULE_STEP_MINUTES === 0 &&
    (end % SCHEDULE_STEP_MINUTES === 0 || end === LAST_MINUTE)
  )
}

export function validBreak(start: number, end: number) {
  return validRange(start, end, SCHEDULE_STEP_MINUTES)
}

export function validOpeningHours(opens: number | null, closes: number | null) {
  return opens !== null && closes !== null && validRange(opens, closes, CALENDAR_BLOCK_MINUTES)
}

export class InvalidAvailabilityInputError extends Error {
  constructor() {
    super('Data local ou instante de referência inválido.')
  }
}

export type AvailabilityRules = {
  weekly: { isActive: boolean; opensAtMinute: number | null; closesAtMinute: number | null } | null
  breaks: ReadonlyArray<{ startsAtMinute: number; endsAtMinute: number; isActive: boolean }>
  weeklySlotBlocks: ReadonlyArray<{ startsAtMinute: number; isBlocked: boolean }>
  dateBlocked: boolean
  dateSlotBlocks: ReadonlyArray<{ startsAtMinute: number; isBlocked: boolean }>
}
export type AvailabilitySlot = {
  localDate: string
  startsAtMinute: number
  endsAtMinute: number
  startsAtLocal: string
  endsAtLocal: string
  startsAtUtc: string
  endsAtUtc: string
  startOffsetMinutes: number
  endOffsetMinutes: number
}
export type AvailabilityResult = {
  localDate: string
  weekday: number
  timezone: typeof BOOKING_TIMEZONE
  slotDurationMinutes: typeof BOOKING_SLOT_MINUTES
  /** What the appointment takes: its length rounded up to whole slots. */
  durationMinutes: number
  slots: AvailabilitySlot[]
}

export function validateAvailabilityInput(localDate: string, now: DateTime) {
  if (!isLocalCalendarDate(localDate) || !DateTime.isDateTime(now) || !now.isValid)
    throw new InvalidAvailabilityInputError()
}

export function localWeekday(localDate: string) {
  if (!isLocalCalendarDate(localDate)) throw new InvalidAvailabilityInputError()
  return ((calendarDayNumber(localDate) - 1) % 7) + 1
}

function localBoundary(localDate: string, minute: number): DateTime | null {
  const [year, month, day] = localDate.split('-').map(Number)
  // UTC here is ONLY a neutral calendar for advancing 24:00 to the next date.
  // It is never interpreted as the actual instant of the requested local boundary.
  const calendar = DateTime.fromObject({ year, month, day }, { zone: 'UTC' }).plus({
    days: minute === 1440 ? 1 : 0,
  })
  if (!calendar.isValid || calendar.year > 9999) return null
  const hour = minute === 1440 ? 0 : Math.floor(minute / 60)
  const minuteOfHour = minute % 60
  const local = DateTime.fromObject(
    {
      year: calendar.year,
      month: calendar.month,
      day: calendar.day,
      hour,
      minute: minuteOfHour,
      second: 0,
      millisecond: 0,
    },
    { zone: BOOKING_TIMEZONE }
  )
  // Luxon normally normalizes nonexistent times. Reject rather than silently move
  // a slot; also reject both interpretations of ambiguous local boundaries.
  if (
    !local.isValid ||
    local.year !== calendar.year ||
    local.month !== calendar.month ||
    local.day !== calendar.day ||
    local.hour !== hour ||
    local.minute !== minuteOfHour ||
    local.getPossibleOffsets().length !== 1
  )
    return null
  return local
}

/** Rounds up to whole slots: 45 minutes take two, so 60. */
export function occupiedMinutes(minutes: number) {
  return Math.max(1, Math.ceil(minutes / BOOKING_SLOT_MINUTES)) * BOOKING_SLOT_MINUTES
}

/**
 * Whether a whole appointment fits the calendar, wherever it starts. Blocks cover a
 * full hour, so like breaks they exclude every appointment they touch.
 */
export function fitsCalendar(startMinute: number, endMinute: number, rules: AvailabilityRules) {
  const { weekly } = rules
  if (
    !weekly?.isActive ||
    rules.dateBlocked ||
    !validOpeningHours(weekly.opensAtMinute, weekly.closesAtMinute)
  )
    return false
  return (
    startMinute >= weekly.opensAtMinute! &&
    endMinute <= weekly.closesAtMinute! &&
    !rules.breaks.some(
      (pause) =>
        pause.isActive && startMinute < pause.endsAtMinute && endMinute > pause.startsAtMinute
    ) &&
    ![...rules.weeklySlotBlocks, ...rules.dateSlotBlocks].some(
      (block) =>
        block.isBlocked &&
        startMinute < block.startsAtMinute + CALENDAR_BLOCK_MINUTES &&
        endMinute > block.startsAtMinute
    )
  )
}

/** Pure calculation: no database, system clock, HTTP, service catalogue or mutation. */
export function calculateBookingAvailability(
  localDate: string,
  rules: AvailabilityRules,
  now: DateTime,
  serviceMinutes: number = BOOKING_SLOT_MINUTES
): AvailabilityResult {
  validateAvailabilityInput(localDate, now)
  const durationMinutes = occupiedMinutes(serviceMinutes)
  const result: AvailabilityResult = {
    localDate,
    weekday: localWeekday(localDate),
    timezone: BOOKING_TIMEZONE,
    slotDurationMinutes: BOOKING_SLOT_MINUTES,
    durationMinutes,
    slots: [],
  }
  const weekly = rules.weekly
  if (!weekly?.isActive || rules.dateBlocked) return result
  const opens = weekly.opensAtMinute
  const closes = weekly.closesAtMinute
  if (opens === null || closes === null || !validOpeningHours(opens, closes)) return result
  // Candidates are counted from the opening time: 09:10, 09:40, 10:10...
  for (
    let startMinute = opens;
    startMinute + durationMinutes <= closes;
    startMinute += BOOKING_SLOT_MINUTES
  ) {
    const endMinute = startMinute + durationMinutes
    if (!fitsCalendar(startMinute, endMinute, rules)) continue
    const start = localBoundary(localDate, startMinute)
    const end = localBoundary(localDate, endMinute)
    if (
      !start ||
      !end ||
      end.toMillis() - start.toMillis() !== durationMinutes * 60 * 1000 ||
      start.toMillis() <= now.toMillis()
    )
      continue
    result.slots.push({
      localDate,
      startsAtMinute: startMinute,
      endsAtMinute: endMinute,
      startsAtLocal: start.toISO({ includeOffset: false })!,
      endsAtLocal: end.toISO({ includeOffset: false })!,
      startsAtUtc: start.toUTC().toISO()!,
      endsAtUtc: end.toUTC().toISO()!,
      startOffsetMinutes: start.offset,
      endOffsetMinutes: end.offset,
    })
  }
  result.slots.sort(
    (left, right) =>
      DateTime.fromISO(left.startsAtUtc).toMillis() - DateTime.fromISO(right.startsAtUtc).toMillis()
  )
  return result
}
