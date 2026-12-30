import type { Coverage } from '@opengitcalendar/types'
import { discoverRepos } from '../git/discover.ts'
import { projectKey, remoteHosts } from '../git/repo-info.ts'
import { scanRepo, unionDays, type DayFingerprints } from '../git/scan.ts'

export type CoveredBy = Coverage['covered'][number]['provider']

/** The provider whose verified sync already counts all of this repo's commits, if any. */
export async function coveredBy(repo: string, coverage: Coverage | undefined): Promise<CoveredBy | undefined> {
  const found = await coverageFor(repo, coverage)
  return found?.until === undefined ? found?.provider : undefined
}

/**
 * What the user's verified sources count of this repo, if anything: all of
 * it, or with `until` (a locked source, OGC-31) its commits up to that day.
 */
export async function coverageFor(repo: string, coverage: Coverage | undefined): Promise<{ provider: CoveredBy; until?: string | undefined } | undefined> {
  if (coverage === undefined || coverage.covered.length === 0) return undefined
  const hosts = await remoteHosts(repo)
  const found = coverage.covered.filter((c) => hosts.includes(c.host))
  // Several remotes: a live sync leaves the repo out, else the latest locked day counts.
  return found.find((c) => c.until === undefined) ?? found.sort((a, b) => ((a.until ?? '') < (b.until ?? '') ? 1 : -1))[0]
}

/** One project: a repo with its clones and worktrees. */
export interface RepoGroup {
  /** 1-based, stable between runs (sorted by first path). */
  index: number
  paths: string[]
  /** Commits by the given emails, each counted once across the group; null without emails or when unreadable. */
  commits: number | null
}

export interface FoundRepos {
  groups: RepoGroup[]
  /** Projects left out because a verified source already counts them. */
  skipped: { provider: CoveredBy; projects: number }[]
}

/**
 * Finds repos under `roots`, merges clones and worktrees into one project,
 * leaves out projects a verified sync already counts (no double reporting),
 * and counts the user's commits in the rest.
 */
export async function findRepos(roots: readonly string[], emails: readonly string[], coverage: Coverage | undefined, salt: Buffer): Promise<FoundRepos> {
  const byKey = new Map<string, string[]>()
  for (const path of await discoverRepos(roots)) {
    const key = await projectKey(path)
    byKey.set(key, [...(byKey.get(key) ?? []), path])
  }
  const skippedCount = new Map<CoveredBy, number>()
  const kept: string[][] = []
  for (const paths of byKey.values()) {
    let provider: CoveredBy | undefined
    for (const path of paths) provider ??= await coveredBy(path, coverage)
    if (provider !== undefined) skippedCount.set(provider, (skippedCount.get(provider) ?? 0) + 1)
    else kept.push(paths)
  }
  kept.sort((a, b) => ((a[0] ?? '') < (b[0] ?? '') ? -1 : 1))
  const groups: RepoGroup[] = []
  for (const [i, paths] of kept.entries()) {
    let commits: number | null = null
    if (emails.length > 0) {
      try {
        const results: DayFingerprints[] = []
        for (const path of paths) results.push(await scanRepo(path, { emails: [...emails], salt }))
        commits = [...unionDays(results).values()].reduce((n, set) => n + set.size, 0)
      } catch {
        commits = null
      }
    }
    groups.push({ index: i + 1, paths, commits })
  }
  return { groups, skipped: [...skippedCount].map(([provider, projects]) => ({ provider, projects })) }
}

const NAMES: Record<CoveredBy, string> = { github: 'GitHub', gitlab: 'GitLab' }

/** "Skipped 2 repos already counted by your verified GitHub sync." or '' */
export function skippedNote(skipped: FoundRepos['skipped']): string {
  return skipped
    .map((s) => `Skipped ${s.projects} ${s.projects === 1 ? 'repo' : 'repos'} already counted by your verified ${NAMES[s.provider]} sync (no double counting).\n`)
    .join('')
}

export interface PartlyCounted {
  provider: CoveredBy
  until: string
  projects: number
}

/** "1 repo: commits up to 2026-12-29 are already in your locked GitHub history, only later ones count." or '' */
export function partlyNote(partly: readonly PartlyCounted[]): string {
  return partly
    .map((p) => `${p.projects} ${p.projects === 1 ? 'repo' : 'repos'}: commits up to ${p.until} are already in your locked ${NAMES[p.provider]} history, only later ones count.\n`)
    .join('')
}
