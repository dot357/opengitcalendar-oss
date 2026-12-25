import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/** Throwaway git repos for tests. Commits are empty, with fixed author and dates. */
export function tempDir(prefix = 'ogc-test-'): { path: string; cleanup: () => void } {
  const path = mkdtempSync(join(tmpdir(), prefix))
  return { path, cleanup: () => rmSync(path, { recursive: true, force: true }) }
}

const BASE_ENV = {
  PATH: process.env.PATH ?? '',
  HOME: process.env.HOME ?? '',
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_CONFIG_GLOBAL: '/dev/null',
  LC_ALL: 'C',
}

export function git(cwd: string, args: string[], env: Record<string, string> = {}): string {
  return execFileSync('git', args, { cwd, env: { ...BASE_ENV, ...env }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
}

export function initRepo(path: string): void {
  git(path, ['init', '-q', '-b', 'main'])
  git(path, ['config', 'user.name', 'Fixture'])
  git(path, ['config', 'user.email', 'fixture@example.test'])
}

export interface CommitSpec {
  email: string
  /** e.g. `2026-11-20T23:30:00+01:00` */
  date: string
  message?: string
  name?: string
}

export function commit(path: string, spec: CommitSpec): void {
  const env = {
    GIT_AUTHOR_NAME: spec.name ?? 'Author',
    GIT_AUTHOR_EMAIL: spec.email,
    GIT_AUTHOR_DATE: spec.date,
    GIT_COMMITTER_NAME: spec.name ?? 'Author',
    GIT_COMMITTER_EMAIL: spec.email,
    GIT_COMMITTER_DATE: spec.date,
  }
  git(path, ['commit', '-q', '--allow-empty', '-m', spec.message ?? 'work'], env)
}

export function writeMailmap(path: string, content: string): void {
  writeFileSync(join(path, '.mailmap'), content)
  git(path, ['add', '.mailmap'])
  git(path, ['commit', '-q', '-m', 'mailmap'])
}
