import { toLevels } from '@opengitcalendar/core'
import { MAX_PAYLOAD_DAYS, Payload, type PayloadDay } from '@opengitcalendar/types'

/** Later syncs resend this many recent days; the server freezes days older than 7. */
export const RECENT_DAYS = 30

/** Today's date on this machine's calendar (commit days use the author's own zone too). */
export function localDate(now: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

/** The `count` dates ending on `today`, oldest first. */
export function lastDates(today: string, count: number): string[] {
  const end = new Date(`${today}T00:00:00Z`)
  const dates: string[] = []
  for (let i = count - 1; i >= 0; i--) {
    const day = new Date(end)
    day.setUTCDate(end.getUTCDate() - i)
    dates.push(day.toISOString().slice(0, 10))
  }
  return dates
}

export interface BuildInput {
  sourceId: string
  kind: 'counts' | 'levels'
  /** Commit count per day, the full local history. */
  counts: readonly PayloadDay[]
  today: string
  /** First sync sends the whole history; later ones the recent window. */
  firstSync: boolean
}

/**
 * Builds the one payload for a source. The recent window always includes zero
 * days, so a day that lost commits (a rebase) is corrected on the server.
 * Levels are computed over the whole history, then cut to the window.
 * The result is checked with the strict schema here, and again by the uploader.
 */
export function buildPayload(input: BuildInput): Payload {
  const past = input.counts.filter((d) => d.date <= input.today)
  const values = input.kind === 'levels' ? toLevels(past) : new Map(past.map((d) => [d.date, d.value]))
  const recent = lastDates(input.today, RECENT_DAYS)
  const dates = input.firstSync ? [...new Set([...past.map((d) => d.date), ...recent])].sort() : recent
  const days = dates.slice(-MAX_PAYLOAD_DAYS).map((date) => ({ date, value: values.get(date) ?? 0 }))
  return Payload.parse({ sourceId: input.sourceId, days })
}
