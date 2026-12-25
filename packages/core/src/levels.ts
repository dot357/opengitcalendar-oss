import type { IsoDate, Level, PayloadDay } from '@opengitcalendar/types'

/**
 * Maps daily counts to levels 0-4 with quartiles of the non-zero days
 * (GitHub-style), so one heavy day does not pale the rest:
 *   0 → 0; ≤ Q1 → 1; ≤ Q2 → 2; ≤ Q3 → 3; above Q3 → 4.
 * Days at the maximum always get 4, so uniform activity shows as full colour
 * instead of the palest shade.
 */
export function toLevels(days: Iterable<PayloadDay>): Map<IsoDate, Level> {
  const list = [...days]
  const active = list.map((d) => d.value).filter((v) => v > 0).sort((a, b) => a - b)
  const levels = new Map<IsoDate, Level>()
  if (active.length === 0) {
    for (const d of list) levels.set(d.date, 0)
    return levels
  }
  const q1 = quantile(active, 0.25)
  const q2 = quantile(active, 0.5)
  const q3 = quantile(active, 0.75)
  const max = active[active.length - 1] as number
  for (const { date, value } of list) {
    levels.set(date, levelOf(value, q1, q2, q3, max))
  }
  return levels
}

function levelOf(value: number, q1: number, q2: number, q3: number, max: number): Level {
  if (value <= 0) return 0
  if (value >= max || value > q3) return 4
  if (value > q2) return 3
  if (value > q1) return 2
  return 1
}

/** Nearest-rank quantile of a sorted, non-empty list. */
function quantile(sorted: readonly number[], p: number): number {
  const rank = Math.max(1, Math.ceil(p * sorted.length))
  return sorted[rank - 1] as number
}

/** Clamps already-levelled values (sources that upload levels only) to 0-4. */
export function asLevels(days: Iterable<PayloadDay>): Map<IsoDate, Level> {
  const levels = new Map<IsoDate, Level>()
  for (const { date, value } of days) levels.set(date, Math.min(4, Math.max(0, Math.trunc(value))))
  return levels
}
