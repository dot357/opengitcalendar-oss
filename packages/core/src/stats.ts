import type { IsoDate } from '@opengitcalendar/types'
import { toDayNumber } from './days.ts'

export interface Stats {
  total: number
  activeDays: number
  /** Consecutive active days ending today, or yesterday if today has nothing yet. */
  currentStreak: number
  longestStreak: number
  bestDay?: { date: IsoDate; value: number }
}

/** Streaks counted over verified sources only (provider-synced, fresh, not flagged): OGC-17 D5. */
export interface VerifiedStreaks {
  currentStreak: number
  longestStreak: number
}

/**
 * How much of a streak verified days carry, for its label: `none` (no
 * streak), `verified` (verified days alone make the whole streak),
 * `self-reported` (none of it), or `partial` with the verified length.
 */
export type StreakProvenance = { kind: 'none' | 'verified' | 'self-reported' } | { kind: 'partial'; verified: number }

export function streakProvenance(full: number, verified: number): StreakProvenance {
  if (full <= 0) return { kind: 'none' }
  if (verified >= full) return { kind: 'verified' }
  if (verified <= 0) return { kind: 'self-reported' }
  return { kind: 'partial', verified }
}

/** Totals and streaks over merged days (one value per date). Pure; `today` is the caller's UTC date. */
export function computeStats(days: readonly { date: IsoDate; value: number }[], today: IsoDate): Stats {
  const active = new Set<number>()
  let total = 0
  let bestDay: Stats['bestDay']
  for (const { date, value } of days) {
    if (value <= 0) continue
    total += value
    active.add(toDayNumber(date))
    if (bestDay === undefined || value > bestDay.value || (value === bestDay.value && date > bestDay.date)) bestDay = { date, value }
  }

  let longestStreak = 0
  for (const n of active) {
    if (active.has(n - 1)) continue // count each run once, from its first day
    let length = 1
    while (active.has(n + length)) length++
    longestStreak = Math.max(longestStreak, length)
  }

  const t = toDayNumber(today)
  const end = active.has(t) ? t : active.has(t - 1) ? t - 1 : undefined
  let currentStreak = 0
  while (end !== undefined && active.has(end - currentStreak)) currentStreak++

  return { total, activeDays: active.size, currentStreak, longestStreak, ...(bestDay === undefined ? {} : { bestDay }) }
}

/** Shares that add up to exactly 100 (largest remainder), in input order. */
export function percentages(values: readonly number[]): number[] {
  const sum = values.reduce((a, b) => a + b, 0)
  if (sum <= 0) return values.map(() => 0)
  const raw = values.map((v) => (v / sum) * 100)
  const floors = raw.map(Math.floor)
  let left = 100 - floors.reduce((a, b) => a + b, 0)
  const order = raw.map((r, i) => [r - Math.floor(r), i] as const).sort((a, b) => b[0] - a[0] || a[1] - b[1])
  for (const [, i] of order) {
    if (left <= 0) break
    floors[i] = (floors[i] as number) + 1
    left--
  }
  return floors
}

