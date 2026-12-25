import { CliError } from '../errors.ts'
import type { DayFingerprints } from '../git/scan.ts'
import { readIfExists, writeFileAtomic } from './files.ts'
import { ledgerPath } from './paths.ts'

/**
 * Local memory of counted commits per source: day → salted fingerprints.
 * It lets history survive a deleted or re-cloned repo and makes clones count
 * once. It holds no hashes, paths or emails.
 */
export type Ledger = DayFingerprints

/** Days younger than this are recounted from live refs only (rebases, amends). */
export const LIVE_WINDOW_DAYS = 14

const DATE = /^\d{4}-\d{2}-\d{2}$/
const PRINT = /^[0-9a-f]{32}$/

/** First day (inclusive) of the live window that ends on `today`. */
export function liveWindowStart(today: string, days = LIVE_WINDOW_DAYS): string {
  const start = new Date(`${today}T00:00:00Z`)
  start.setUTCDate(start.getUTCDate() - (days - 1))
  return start.toISOString().slice(0, 10)
}

/**
 * Merges a live scan into the ledger. Inside the live window the scan replaces
 * the ledger, so a rebased commit is not counted under its old and new hash.
 * Older days keep everything ever seen (union).
 */
export function mergeLedger(ledger: Ledger, live: DayFingerprints, today: string): Ledger {
  const windowStart = liveWindowStart(today)
  const merged: Ledger = new Map()
  for (const [date, prints] of ledger) {
    if (date < windowStart) merged.set(date, new Set(prints))
  }
  for (const [date, prints] of live) {
    let set = merged.get(date)
    if (set === undefined) merged.set(date, (set = new Set()))
    for (const print of prints) set.add(print)
  }
  return merged
}

/** Commit count per day, sorted by date. */
export function countDays(ledger: Ledger): { date: string; value: number }[] {
  return [...ledger]
    .filter(([, prints]) => prints.size > 0)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([date, prints]) => ({ date, value: prints.size }))
}

export async function loadLedger(dir: string, sourceId: string): Promise<Ledger> {
  const raw = await readIfExists(ledgerPath(dir, sourceId))
  if (raw === undefined) return new Map()
  return parseLedger(raw.toString('utf8'))
}

export async function saveLedger(dir: string, sourceId: string, ledger: Ledger): Promise<void> {
  const days: Record<string, string[]> = {}
  for (const [date, prints] of [...ledger].sort(([a], [b]) => (a < b ? -1 : 1))) {
    if (prints.size > 0) days[date] = [...prints].sort()
  }
  await writeFileAtomic(ledgerPath(dir, sourceId), `${JSON.stringify({ version: 1, days })}\n`)
}

/** Strict parse: a damaged ledger is an error, never silently reset (that would lose history). */
export function parseLedger(text: string): Ledger {
  const damaged = () => new CliError('a local ledger file is damaged; remove it to rebuild from your repos')
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    throw damaged()
  }
  if (typeof data !== 'object' || data === null || (data as { version?: unknown }).version !== 1) throw damaged()
  const days = (data as { days?: unknown }).days
  if (typeof days !== 'object' || days === null || Array.isArray(days)) throw damaged()
  const ledger: Ledger = new Map()
  for (const [date, prints] of Object.entries(days)) {
    if (!DATE.test(date) || !Array.isArray(prints)) throw damaged()
    if (!prints.every((print): print is string => typeof print === 'string' && PRINT.test(print))) throw damaged()
    ledger.set(date, new Set(prints))
  }
  return ledger
}
