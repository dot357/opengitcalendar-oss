import { scanRepo, unionDays, type DayFingerprints } from '../git/scan.ts'
import { countDays, mergeLedger, type Ledger } from '../state/ledger.ts'
import type { SourceConfig } from '../state/config.ts'

export interface SourceScan {
  /** 1-based indexes of repos git could not read. Non-empty means incomplete: do not upload. */
  failedRepos: number[]
  ledger: Ledger
  counts: { date: string; value: number }[]
}

/**
 * Scans every repo of a source and merges the result into its ledger.
 * One unreadable repo does not stop the others, but marks the scan incomplete,
 * so a missing repo can never shrink recent days on the server.
 */
export async function scanSource(source: SourceConfig, ledger: Ledger, salt: Buffer, today: string): Promise<SourceScan> {
  const results: DayFingerprints[] = []
  const failedRepos: number[] = []
  for (const [index, repo] of source.repos.entries()) {
    try {
      results.push(await scanRepo(repo, { emails: source.emails, salt }))
    } catch {
      failedRepos.push(index + 1)
    }
  }
  const merged = mergeLedger(ledger, unionDays(results), today)
  return { failedRepos, ledger: merged, counts: countDays(merged) }
}
