import { lstat, readdir } from 'node:fs/promises'
import { join, resolve } from 'node:path'

/** Folders that never hold your own repos, or are too big to walk. */
const SKIP = new Set(['node_modules', 'vendor', 'bower_components', 'Pods', 'target', 'dist', 'build', '.cache'])

export const MAX_DEPTH = 4

/**
 * Finds git repos under the given roots: any folder with a `.git` entry (a
 * directory, or a file for worktrees and submodules). Does not descend into a
 * repo, follow symlinks or enter hidden folders. Result is sorted, so `#N`
 * indexes are stable between runs (D11 `--pick`).
 */
export async function discoverRepos(roots: readonly string[], maxDepth = MAX_DEPTH): Promise<string[]> {
  const found = new Set<string>()
  const walk = async (dir: string, depth: number): Promise<void> => {
    const entries = await readdir(dir, { withFileTypes: true }).catch(() => [])
    if (entries.some((entry) => entry.name === '.git')) {
      found.add(dir)
      return
    }
    if (depth >= maxDepth) return
    for (const entry of entries) {
      if (!entry.isDirectory() || entry.name.startsWith('.') || SKIP.has(entry.name)) continue
      await walk(join(dir, entry.name), depth + 1)
    }
  }
  for (const root of roots) {
    const path = resolve(root)
    const info = await lstat(path).catch(() => undefined)
    if (info?.isDirectory() === true) await walk(path, 0)
  }
  return [...found].sort()
}
