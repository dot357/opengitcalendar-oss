import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { join } from 'node:path'
import { ScanParser, fingerprint, scanRepo, unionDays, type DayFingerprints } from '../../src/git/scan.ts'
import { GitError } from '../../src/git/git-error.ts'
import { commit, git, initRepo, tempDir } from './fixture.ts'

const ME = 'me@example.test'
const salt = randomBytes(32)
const counts = (days: DayFingerprints) => Object.fromEntries([...days].map(([d, s]) => [d, s.size]))

test('counts only exact author emails, case-insensitive, never by substring', async (t) => {
  const dir = tempDir()
  t.after(dir.cleanup)
  initRepo(dir.path)
  commit(dir.path, { email: 'Me@Example.TEST', date: '2026-11-20T10:00:00+00:00' })
  commit(dir.path, { email: 'xme@example.test', date: '2026-11-20T11:00:00+00:00' })
  commit(dir.path, { email: 'me@example.test.evil', date: '2026-11-20T12:00:00+00:00' })
  commit(dir.path, { email: 'other@example.test', date: '2026-11-20T13:00:00+00:00' })
  assert.deepEqual(counts(await scanRepo(dir.path, { emails: [ME], salt })), { '2026-11-20': 1 })
})

test("buckets by the commit's own timezone, not the machine's", async (t) => {
  const dir = tempDir()
  t.after(dir.cleanup)
  initRepo(dir.path)
  commit(dir.path, { email: ME, date: '2026-11-20T23:30:00+01:00' }) // 22:30 UTC, still the 20th
  commit(dir.path, { email: ME, date: '2026-11-21T00:30:00+09:00' }) // 20th in UTC, the 21st for the author
  assert.deepEqual(counts(await scanRepo(dir.path, { emails: [ME], salt })), { '2026-11-20': 1, '2026-11-21': 1 })
})

test('skips merge commits and includes other branches (--all)', async (t) => {
  const dir = tempDir()
  t.after(dir.cleanup)
  initRepo(dir.path)
  commit(dir.path, { email: ME, date: '2026-11-18T10:00:00+00:00' })
  git(dir.path, ['checkout', '-q', '-b', 'side'])
  commit(dir.path, { email: ME, date: '2026-11-19T10:00:00+00:00' })
  git(dir.path, ['checkout', '-q', 'main'])
  commit(dir.path, { email: ME, date: '2026-11-19T11:00:00+00:00' })
  git(dir.path, ['checkout', '-q', '-b', 'unmerged'])
  commit(dir.path, { email: ME, date: '2026-11-21T10:00:00+00:00' })
  git(dir.path, ['checkout', '-q', 'main'])
  git(dir.path, ['merge', '-q', '--no-ff', '-m', 'merge', 'side'], {
    GIT_AUTHOR_NAME: 'A', GIT_AUTHOR_EMAIL: ME, GIT_AUTHOR_DATE: '2026-11-20T10:00:00+00:00',
    GIT_COMMITTER_NAME: 'A', GIT_COMMITTER_EMAIL: ME, GIT_COMMITTER_DATE: '2026-11-20T10:00:00+00:00',
  })
  assert.deepEqual(counts(await scanRepo(dir.path, { emails: [ME], salt })), {
    '2026-11-18': 1,
    '2026-11-19': 2,
    '2026-11-21': 1,
  })
})

test('a clone counts once in the union', async (t) => {
  const dir = tempDir()
  t.after(dir.cleanup)
  const a = join(dir.path, 'a')
  const b = join(dir.path, 'b')
  git(dir.path, ['init', '-q', '-b', 'main', a])
  initRepo(a)
  commit(a, { email: ME, date: '2026-11-20T10:00:00+00:00' })
  git(dir.path, ['clone', '-q', a, b])
  commit(b, { email: ME, date: '2026-11-20T11:00:00+00:00' })
  const union = unionDays([await scanRepo(a, { emails: [ME], salt }), await scanRepo(b, { emails: [ME], salt })])
  assert.deepEqual(counts(union), { '2026-11-20': 2 })
})

test('an empty repo yields nothing; a missing repo fails without the path in the message', async (t) => {
  const dir = tempDir('ogc-LEAK_MARKER_path-')
  t.after(dir.cleanup)
  initRepo(dir.path)
  assert.equal((await scanRepo(dir.path, { emails: [ME], salt })).size, 0)
  await assert.rejects(scanRepo(join(dir.path, 'nope'), { emails: [ME], salt }), (error: Error) => {
    assert.ok(error instanceof GitError)
    assert.ok(!error.message.includes('LEAK_MARKER'))
    assert.ok(!error.message.includes(dir.path))
    return true
  })
})

test('the parser handles records split across chunks and skips junk', () => {
  const hash = 'a'.repeat(40)
  const parser = new ScanParser({ emails: [ME], salt })
  const stream = `${hash}\x1f${ME}\x1f2026-11-20\0junk\0${'b'.repeat(40)}\x1f${ME}\x1fnot-a-date\0${'c'.repeat(40)}\x1f${ME}\x1f2026-11-21`
  for (const chunk of stream.match(/.{1,7}/gs) ?? []) parser.push(chunk)
  const days = parser.end()
  assert.deepEqual(counts(days), { '2026-11-20': 1, '2026-11-21': 1 })
  assert.ok(days.get('2026-11-20')?.has(fingerprint(salt, hash)))
})

test('fingerprints depend on the salt and do not contain the hash', () => {
  const hash = 'abcdef0123456789abcdef0123456789abcdef01'
  const one = fingerprint(randomBytes(32), hash)
  const two = fingerprint(randomBytes(32), hash)
  assert.notEqual(one, two)
  assert.match(one, /^[0-9a-f]{32}$/)
  assert.ok(!one.includes(hash.slice(0, 8)))
})
