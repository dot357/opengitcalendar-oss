import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { readFile, stat, utimes, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { countDays, liveWindowStart, loadLedger, mergeLedger, parseLedger, saveLedger, type Ledger } from '../../src/state/ledger.ts'
import { LockedError, STALE_LOCK_MS, withLock } from '../../src/state/files.ts'
import { loadSalt } from '../../src/state/salt.ts'
import { ledgerPath, saltPath } from '../../src/state/paths.ts'
import { fingerprint, scanRepo } from '../../src/git/scan.ts'
import { commit, git, initRepo, tempDir } from '../git/fixture.ts'

const p = (n: number) => n.toString(16).padStart(32, '0')
const ledgerOf = (entries: Record<string, number[]>): Ledger =>
  new Map(Object.entries(entries).map(([date, ns]) => [date, new Set(ns.map(p))]))

test('live window covers the last 14 days including today', () => {
  assert.equal(liveWindowStart('2026-11-22'), '2026-11-09')
})

test('old days are a union, the live window is replaced by the scan', () => {
  const ledger = ledgerOf({ '2026-10-01': [1, 2], '2026-11-20': [3, 4] })
  const live = ledgerOf({ '2026-10-01': [2, 5], '2026-11-20': [6] })
  assert.deepEqual(countDays(mergeLedger(ledger, live, '2026-11-22')), [
    { date: '2026-10-01', value: 3 },
    { date: '2026-11-20', value: 1 },
  ])
})

test('a deleted repo keeps its old history; a rebase in the window is not double counted', async (t) => {
  const dir = tempDir()
  t.after(dir.cleanup)
  initRepo(dir.path)
  const salt = randomBytes(32)
  const opts = { emails: ['me@example.test'], salt }
  commit(dir.path, { email: 'me@example.test', date: '2026-01-05T10:00:00+00:00' })
  commit(dir.path, { email: 'me@example.test', date: '2026-11-20T10:00:00+00:00', message: 'one' })
  let ledger = mergeLedger(new Map(), await scanRepo(dir.path, opts), '2026-11-22')

  git(dir.path, ['commit', '-q', '--amend', '--allow-empty', '-m', 'one, amended'], {
    GIT_AUTHOR_NAME: 'A', GIT_AUTHOR_EMAIL: 'me@example.test', GIT_COMMITTER_NAME: 'A', GIT_COMMITTER_EMAIL: 'me@example.test',
    GIT_COMMITTER_DATE: '2026-11-21T10:00:00+00:00',
  })
  ledger = mergeLedger(ledger, await scanRepo(dir.path, opts), '2026-11-22')
  assert.deepEqual(countDays(ledger), [
    { date: '2026-01-05', value: 1 },
    { date: '2026-11-20', value: 1 },
  ])

  ledger = mergeLedger(ledger, new Map(), '2026-11-22') // repo gone
  assert.deepEqual(countDays(ledger), [{ date: '2026-01-05', value: 1 }])
})

test('save and load round-trip; the file holds only dates and fingerprints', async (t) => {
  const dir = tempDir()
  t.after(dir.cleanup)
  const hash = 'abcdef0123456789abcdef0123456789abcdef01'
  const print = fingerprint(randomBytes(32), hash)
  await saveLedger(dir.path, 'src_1', new Map([['2026-11-20', new Set([print])]]))
  const text = await readFile(ledgerPath(dir.path, 'src_1'), 'utf8')
  assert.equal(text, `{"version":1,"days":{"2026-11-20":["${print}"]}}\n`)
  assert.equal((await stat(ledgerPath(dir.path, 'src_1'))).mode & 0o777, 0o600)
  assert.deepEqual(await loadLedger(dir.path, 'src_1'), new Map([['2026-11-20', new Set([print])]]))
  assert.equal((await loadLedger(dir.path, 'src_missing')).size, 0)
})

test('a damaged ledger is an error, not a silent reset', () => {
  for (const text of ['nope', '{}', '{"version":1,"days":[]}', '{"version":1,"days":{"x":[]}}', `{"version":1,"days":{"2026-11-20":["${'a'.repeat(40)}"]}}`]) {
    assert.throws(() => parseLedger(text), /damaged/)
  }
})

test('salt is created once, 0600, and a damaged salt is refused', async (t) => {
  const dir = tempDir()
  t.after(dir.cleanup)
  const first = await loadSalt(dir.path)
  assert.equal(first.length, 32)
  assert.deepEqual(await loadSalt(dir.path), first)
  assert.equal((await stat(saltPath(dir.path))).mode & 0o777, 0o600)
  await writeFile(saltPath(dir.path), 'short')
  await assert.rejects(loadSalt(dir.path), /damaged/)
})

test('the lock excludes a second run and recovers from a stale lock', async (t) => {
  const dir = tempDir()
  t.after(dir.cleanup)
  const lock = join(dir.path, 'sync.lock')
  await withLock(lock, async () => {
    await assert.rejects(withLock(lock, async () => 1), LockedError)
  })
  assert.equal(await withLock(lock, async () => 2), 2)

  await writeFile(lock, '')
  const old = new Date(Date.now() - STALE_LOCK_MS - 1000)
  await utimes(lock, old, old)
  assert.equal(await withLock(lock, async () => 3), 3)
})
