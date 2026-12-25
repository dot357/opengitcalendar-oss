import type { IsoDate, PayloadDay } from '@opengitcalendar/types'

export interface Overlap {
  group: string
  whole: boolean
}

/** One source's days. */
export interface SourceDays {
  provider: string
  /**
   * What dominant mode groups by: the source (its id or user-chosen label),
   * never anything derived from emails or repos. Defaults to `provider`.
   */
  key?: string
  /**
   * Sources that may count the same work share an overlap group (D13). A
   * `whole` source covers all of one account's work (an OAuth source synced
   * from the provider); the others are parts (CLI scans of some repos).
   * Per day the group counts max(sum of wholes, sum of parts): two linked
   * accounts are different work and add up, and OAuth and CLI do not double
   * count while separate CLI sources still add up.
   */
  overlap?: Overlap
  days: readonly PayloadDay[]
}

/**
 * merged: one value per day, the sum over all sources.
 * dominant: same sum, plus the source (`key`, else provider) with the most
 * activity that day, which colours the cell. Ties go to the key that sorts first.
 */
export type MergeMode = 'merged' | 'dominant'

export interface MergedDay {
  date: IsoDate
  value: number
  /** Dominant mode, days with activity: the winning source key. */
  source?: string
}

export function mergeSources(sources: readonly SourceDays[], mode: MergeMode): MergedDay[] {
  const byDate = new Map<IsoDate, Map<string, number>>()
  const overlapOf = new Map<string, Overlap>()
  for (const { provider, key, overlap, days } of sources) {
    const group = key ?? provider
    if (overlap !== undefined) overlapOf.set(group, overlap)
    for (const { date, value } of days) {
      const perGroup = byDate.get(date) ?? new Map<string, number>()
      perGroup.set(group, (perGroup.get(group) ?? 0) + value)
      byDate.set(date, perGroup)
    }
  }
  const merged: MergedDay[] = []
  for (const [date, perGroup] of byDate) {
    const counted: [string, number][] = []
    const tagged = new Map<string, { wholes: [string, number][]; wholeSum: number; parts: number; topPart?: [string, number] }>()
    for (const entry of [...perGroup].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
      const overlap = overlapOf.get(entry[0])
      if (overlap === undefined) {
        counted.push(entry)
        continue
      }
      const t = tagged.get(overlap.group) ?? { wholes: [], wholeSum: 0, parts: 0 }
      if (overlap.whole) {
        t.wholes.push(entry)
        t.wholeSum += entry[1]
      } else {
        t.parts += entry[1]
        if (t.topPart === undefined || entry[1] > t.topPart[1]) t.topPart = entry
      }
      tagged.set(overlap.group, t)
    }
    // A group counts once: its whole sources (each kept, so dominant mode can colour by account),
    // or its parts' sum when that is higher (ties go to the wholes).
    for (const t of tagged.values()) {
      if (t.wholes.length > 0 && t.wholeSum >= t.parts) counted.push(...t.wholes)
      else if (t.topPart !== undefined) counted.push([t.topPart[0], t.parts])
    }
    let value = 0
    let top: [string, number] | undefined
    for (const entry of counted.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
      value += entry[1]
      if (entry[1] > 0 && (top === undefined || entry[1] > top[1])) top = entry
    }
    merged.push(mode === 'dominant' && top !== undefined ? { date, value, source: top[0] } : { date, value })
  }
  return merged.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
}
