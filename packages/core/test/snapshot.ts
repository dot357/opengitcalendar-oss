import assert from 'node:assert/strict'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const DIR = join(dirname(fileURLToPath(import.meta.url)), 'snapshots')

/**
 * Compares `actual` with test/snapshots/<name>. Missing snapshots are written;
 * UPDATE_SNAPSHOTS=1 rewrites them. In CI a missing snapshot fails.
 */
export function matchSnapshot(name: string, actual: string): void {
  const file = join(DIR, name)
  if (process.env.UPDATE_SNAPSHOTS === '1' || (!existsSync(file) && process.env.CI !== 'true')) {
    mkdirSync(DIR, { recursive: true })
    writeFileSync(file, actual)
    return
  }
  assert.ok(existsSync(file), `missing snapshot ${name}; run UPDATE_SNAPSHOTS=1 pnpm test locally`)
  assert.equal(actual, readFileSync(file, 'utf8'), `snapshot ${name} changed; review it, then UPDATE_SNAPSHOTS=1 pnpm test`)
}
