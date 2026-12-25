import { createHash } from 'node:crypto'
import { runGit } from './run.ts'

/** Day (author's own timezone, `YYYY-MM-DD`) → salted commit fingerprints. */
export type DayFingerprints = Map<string, Set<string>>

export interface ScanOptions {
  /** Author emails that count as "you". Compared exactly, case-insensitive. */
  emails: readonly string[]
  /** Per-install random salt (state/salt). Fingerprints are useless without it. */
  salt: Buffer
}

const FIELD = '\x1f'
const RECORD = '\0'
const DATE = /^\d{4}-\d{2}-\d{2}$/
const HASH = /^[0-9a-f]{40,64}$/

/**
 * Arguments for one repo. `--all` covers every local and remote-tracking ref,
 * `--no-merges` drops merge commits, `%aE` honours .mailmap, and `format:` keeps
 * each commit in its own timezone, so a 23:30 commit stays on its own day.
 * `core.fsmonitor=false` stops a repo's own config from making git start a
 * monitor program; signatures are not checked (no gpg calls).
 */
export function scanArgs(repo: string): string[] {
  return [
    '-C', repo,
    '-c', 'core.fsmonitor=false',
    '-c', 'log.showSignature=false',
    'log', '--all', '--no-merges', '--use-mailmap', '-z',
    `--format=%H${FIELD}%aE${FIELD}%ad`,
    '--date=format:%Y-%m-%d',
  ]
}

/** Salted, truncated sha256 of a commit hash. The hash itself never leaves this module. */
export function fingerprint(salt: Buffer, commitHash: string): string {
  return createHash('sha256').update(salt).update(commitHash).digest('hex').slice(0, 32)
}

/**
 * Streaming parser for `scanArgs` output. Keeps only commits whose author email
 * is in `emails` and turns each into a fingerprint on its day. Malformed records
 * are skipped, never echoed.
 */
export class ScanParser {
  readonly days: DayFingerprints = new Map()
  #rest = ''
  readonly #emails: Set<string>
  readonly #salt: Buffer

  constructor(options: ScanOptions) {
    this.#emails = new Set(options.emails.map((email) => email.trim().toLowerCase()))
    this.#salt = options.salt
  }

  push(chunk: string): void {
    const records = (this.#rest + chunk).split(RECORD)
    this.#rest = records.pop() ?? ''
    for (const record of records) this.#record(record)
  }

  end(): DayFingerprints {
    if (this.#rest !== '') this.#record(this.#rest)
    this.#rest = ''
    return this.days
  }

  #record(raw: string): void {
    const fields = raw.replace(/^\n/, '').split(FIELD)
    if (fields.length !== 3) return
    const [hash, email, date] = fields as [string, string, string]
    if (!HASH.test(hash) || !DATE.test(date)) return
    if (!this.#emails.has(email.trim().toLowerCase())) return
    let set = this.days.get(date)
    if (set === undefined) this.days.set(date, (set = new Set()))
    set.add(fingerprint(this.#salt, hash))
  }
}

/** Scans one repo. Rejects with a GitError (exit code only) if git fails. */
export async function scanRepo(repo: string, options: ScanOptions): Promise<DayFingerprints> {
  const parser = new ScanParser(options)
  await runGit(scanArgs(repo), (chunk) => parser.push(chunk))
  return parser.end()
}

/** Union of several repos' results: a commit present in two clones counts once. */
export function unionDays(results: Iterable<DayFingerprints>): DayFingerprints {
  const merged: DayFingerprints = new Map()
  for (const result of results) {
    for (const [date, prints] of result) {
      let set = merged.get(date)
      if (set === undefined) merged.set(date, (set = new Set()))
      for (const print of prints) set.add(print)
    }
  }
  return merged
}
