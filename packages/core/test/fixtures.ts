import type { PayloadDay } from '@opengitcalendar/types'
import { fromDayNumber, toDayNumber } from '../src/days.ts'
import type { SourceDays } from '../src/merge.ts'

/** Deterministic PRNG (mulberry32), so fixtures never change between runs. */
function rng(seed: number): () => number {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** A year of fake activity ending on `end`: quiet weekends, a few heavy days. */
export function fakeDays(seed: number, end = '2026-11-20', activity = 0.6): PayloadDay[] {
  const random = rng(seed)
  const to = toDayNumber(end)
  const days: PayloadDay[] = []
  for (let n = to - 364; n <= to; n++) {
    const weekend = [0, 6].includes((((n + 4) % 7) + 7) % 7)
    const r = random()
    if (r > (weekend ? activity / 4 : activity)) continue
    const value = random() > 0.95 ? 15 + Math.floor(random() * 20) : 1 + Math.floor(random() * 6)
    days.push({ date: fromDayNumber(n), value })
  }
  return days
}

export const SOURCES: SourceDays[] = [
  { provider: 'github', key: 'src_work', days: fakeDays(1) },
  { provider: 'gitlab', key: 'src_oss', days: fakeDays(2, '2026-11-20', 0.4) },
  { provider: 'git', key: 'src_laptop', days: fakeDays(3, '2026-11-20', 0.2) },
]

/** Legend entries for SOURCES (labels are what users type). */
export const LEGEND = [
  { key: 'src_work', label: 'Work' },
  { key: 'src_oss', label: 'Open source' },
  { key: 'src_laptop', label: 'Laptop' },
]
