import type { IsoDate } from '@opengitcalendar/types'

/** Calendar arithmetic on UTC day numbers (days since 1970-01-01). No time zones. */
const MS_PER_DAY = 86_400_000

export function toDayNumber(date: IsoDate): number {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number]
  return Date.UTC(y, m - 1, d) / MS_PER_DAY
}

export function fromDayNumber(day: number): IsoDate {
  return new Date(day * MS_PER_DAY).toISOString().slice(0, 10)
}

/** 0 = Sunday … 6 = Saturday. */
export function weekday(day: number): number {
  return (((day + 4) % 7) + 7) % 7 // 1970-01-01 was a Thursday
}

export function month(day: number): number {
  return new Date(day * MS_PER_DAY).getUTCMonth()
}

export function dayOfMonth(day: number): number {
  return new Date(day * MS_PER_DAY).getUTCDate()
}
