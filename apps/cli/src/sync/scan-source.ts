import { scanRepo, unionDays, type DayFingerprints } from '../git/scan.ts'
import { countDays, mergeLedger, type Ledger } from '../state/ledger.ts'
import type { SourceConfig } from '../state/config.ts'

export interface SourceScan {
  /** 1-based indexes of repos git could not read. Non-empty means incomplete: do not upload. */
  failedRepos: number[]
  ledger: Ledger
  counts: { date: string; value: number }[]
}

export interface LockedHistory {
  after?: ReadonlyMap<string, string>
  lockedLedgers?: readonly Ledger[]
}

/**
 * Scans every repo of a source and merges the result into its ledger.
 * One unreadable repo does not stop the others, but marks the scan incomplete,
 * so a missing repo can never shrink recent days on the server.
 *
 * Nothing locked history holds is counted again (OGC-31): `after` gives, per
 * repo, the last day a locked GitHub/GitLab source counts; `lockedLedgers` are
 * the commits this machine sent for sources that are locked now.
 */
export async function scanSource(source: SourceConfig, ledger: Ledger, salt: Buffer, today: string, locked: LockedHistory = {}): Promise<SourceScan> {
  const results: DayFingerprints[] = []
  const failedRepos: number[] = []
  for (const [index, repo] of source.repos.entries()) {
    try {
      const days = await scanRepo(repo, { emails: source.emails, salt })
      const after = locked.after?.get(repo)
      results.push(after === undefined ? days : new Map([...days].filter(([date]) => date > after)))
    } catch {
      failedRepos.push(index + 1)
    }
  }
  const live = unionDays(results)
  for (const sent of locked.lockedLedgers ?? []) {
    for (const [date, prints] of live) for (const print of sent.get(date) ?? []) prints.delete(print)
  }
  const merged = mergeLedger(ledger, live, today)
  return { failedRepos, ledger: merged, counts: countDays(merged) }
}
