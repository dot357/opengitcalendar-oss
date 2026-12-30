import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { hostOf } from '../../src/git/repo-info.ts'
import { SESSION_ACCOUNT } from '../../src/os/keychain.ts'
import { configPath } from '../../src/state/config.ts'
import { cli, fakeServer, memorySecrets } from '../helpers.ts'
import { commit, git, initRepo, tempDir } from '../git/fixture.ts'

const ME = 'me@corp.test'
const GITHUB = { covered: [{ provider: 'github', host: 'github.com' }] }

test('hostOf: https, ssh, scp-like and credentials; local paths have no host', () => {
  assert.equal(hostOf('https://github.com/me/wb.git'), 'github.com')
  assert.equal(hostOf('https://user:secret@www.GitHub.com/me/wb'), 'github.com')
  assert.equal(hostOf('ssh://git@gitlab.com:22/me/x.git'), 'gitlab.com')
  assert.equal(hostOf('git@github.com:me/wb.git'), 'github.com')
  assert.equal(hostOf('gitlab.corp.example:team/app.git'), 'gitlab.corp.example')
  assert.equal(hostOf('/srv/git/app.git'), undefined)
  assert.equal(hostOf('file:///srv/git/app.git'), undefined)
  assert.equal(hostOf('C:/repos/app'), undefined)
})

/** A folder with: wb (origin on github.com) + its clone + a worktree, and work (origin on a company GitLab). */
function world(t: { after: (fn: () => void) => void }, covered: unknown = GITHUB) {
  const dir = tempDir()
  t.after(dir.cleanup)
  const code = join(dir.path, 'code')
  const make = (name: string, origin: string, day: string) => {
    const path = join(code, name)
    mkdirSync(path, { recursive: true })
    initRepo(path)
    git(path, ['remote', 'add', 'origin', origin])
    commit(path, { email: ME, date: `${day}T10:00:00+00:00`, message: name })
    return path
  }
  const wb = make('wb', 'https://github.com/me/wb.git', '2026-11-18')
  const work = make('work', 'git@gitlab.corp.example:team/app.git', '2026-11-19')
  git(code, ['clone', '-q', wb, join(code, 'wb-copy')])
  git(join(code, 'wb-copy'), ['remote', 'set-url', 'origin', 'https://github.com/me/wb.git'])
  git(wb, ['worktree', 'add', '-q', join(code, 'wb-feature')])
  const state = join(dir.path, 'state')
  const api = fakeServer(({ method, url }) => {
    if (url.pathname.endsWith('/coverage')) return { status: 200, json: covered }
    if (method === 'POST' && url.pathname === '/v1/sources') return { status: 201, json: { source: { id: 'src_1' }, uploadToken: 'ogc_up_1' } }
    if (method === 'POST' && url.pathname === '/v1/upload') return { status: 200, json: {} }
    if (url.pathname === '/v1/me') return { status: 200, json: { handle: 'me', public: false, claimed: true } }
    return undefined
  })
  const secrets = memorySecrets({ [SESSION_ACCOUNT]: 'sess_1' })
  return { code, wb, work, state, api, secrets, deps: { stateDir: state, fetch: api.fetch, secrets } }
}

test('discover leaves out repos a verified sync counts, and shows clones and worktrees as one', async (t) => {
  const w = world(t)
  const listed = await cli(['discover', w.code, '--email', ME], w.deps, { isTTY: true })
  assert.equal(listed.code, 0, listed.stderr)
  assert.ok(listed.stdout.includes(w.work), 'the company repo is offered')
  assert.ok(!listed.stdout.includes(w.wb), 'the GitHub repo is not')
  assert.match(listed.stdout, /Skipped 1 repo already counted by your verified GitHub sync/)
  assert.equal(w.api.calls.find((c) => c.url.pathname === '/v1/sources/coverage')?.headers.authorization, 'Bearer sess_1')

  const none = world(t, { covered: [] })
  const all = await cli(['discover', none.code, '--email', ME, '--json'], none.deps)
  assert.deepEqual(JSON.parse(all.stdout), [{ index: 1, commits: 1, copies: 3 }, { index: 2, commits: 1 }], 'wb, its clone and its worktree: one entry, one commit')
})

test('sync never counts a covered repo, even one added earlier, and says so', async (t) => {
  const w = world(t, { covered: [] })
  await cli(['source', 'add', '--label', 'Laptop', '--email', ME, '--repo', w.wb, '--repo', w.work], w.deps)
  const before = await cli(['sync', '--dry-run'], w.deps)
  assert.match(before.stdout, /\(2 commits\)/)
  await cli(['sync'], w.deps)

  // The user links GitHub later: the next sync leaves wb out for good.
  const later = world(t)
  const deps = { ...later.deps, stateDir: w.state, secrets: w.secrets }
  const result = await cli(['sync'], deps)
  assert.equal(result.code, 0, result.stdout)
  assert.match(result.stdout, /Skipped 1 repo already counted by your verified GitHub sync/)
  assert.match(result.stdout, /Days sent before stay on the server/)
  assert.equal(later.api.calls.find((c) => c.url.pathname === '/v1/upload/coverage')?.headers.authorization, 'Bearer ogc_up_1')
  const saved = JSON.parse(readFileSync(configPath(w.state), 'utf8')).sources[0]
  assert.deepEqual(saved.repos, [w.wb, w.work], 'the repo stays in the source; it is only left out while covered')
  assert.deepEqual(saved.leftOut, [w.wb])
  const sent = JSON.parse(later.api.calls.find((c) => c.url.pathname === '/v1/upload')?.body ?? '') as { days: { date: string; value: number }[] }
  assert.equal(sent.days.find((d) => d.date === '2026-11-18')?.value, 0, "wb's day is no longer counted in the recent window")

  const again = await cli(['sync'], deps)
  assert.match(again.stdout, /Skipped 1 repo/)
  assert.doesNotMatch(again.stdout, /Days sent before/, 'the hint only when a repo is newly left out')

  // GitHub unlinked: wb counts again without any action.
  const unlinked = world(t, { covered: [] })
  const back = await cli(['sync'], { ...unlinked.deps, stateDir: w.state, secrets: w.secrets })
  assert.equal(back.code, 0, back.stdout)
  assert.doesNotMatch(back.stdout, /Skipped/)
  const resent = JSON.parse(unlinked.api.calls.find((c) => c.url.pathname === '/v1/upload')?.body ?? '') as { days: { date: string; value: number }[] }
  assert.equal(resent.days.find((d) => d.date === '2026-11-18')?.value, 1, 'wb is counted again')
  assert.equal(JSON.parse(readFileSync(configPath(w.state), 'utf8')).sources[0].leftOut, undefined)
})

test('a failed upload changes nothing in the source', async (t) => {
  const w = world(t, { covered: [] })
  await cli(['source', 'add', '--label', 'Laptop', '--email', ME, '--repo', w.wb, '--repo', w.work], w.deps)
  const covered = world(t)
  const failing = fakeServer(({ url }) => {
    if (url.pathname.endsWith('/coverage')) return { status: 200, json: GITHUB }
    if (url.pathname === '/v1/upload') return { status: 503, json: {} }
    return undefined
  })
  const result = await cli(['sync'], { ...covered.deps, fetch: failing.fetch, stateDir: w.state, secrets: w.secrets })
  assert.equal(result.code, 1)
  const saved = JSON.parse(readFileSync(configPath(w.state), 'utf8')).sources[0]
  assert.deepEqual([saved.repos, saved.leftOut, saved.lastSync], [[w.wb, w.work], undefined, undefined])
})

test('source add leaves covered repos out; a value after --git-email is refused, not dropped', async (t) => {
  const w = world(t)
  const added = await cli(['source', 'add', '--label', 'Laptop', '--email', ME, '--repo', w.wb, '--repo', w.work], w.deps)
  assert.equal(added.code, 0, added.stderr)
  assert.match(added.stderr, /Skipped 1 repo/)
  assert.deepEqual(JSON.parse(readFileSync(configPath(w.state), 'utf8')).sources[0].repos, [w.work])

  const bad = await cli(['source', 'add', '--label', 'X', '--git-email', 'me@corp.test'], w.deps)
  assert.equal(bad.code, 2)
  assert.match(bad.stderr, /use --email <address>/)
  assert.ok(!bad.stderr.includes('me@corp.test'), 'the value is not echoed')
})

test('a network failure names the server and the cause, not "TypeError"', async (t) => {
  const w = world(t)
  const down = async () => {
    throw new TypeError('fetch failed', { cause: Object.assign(new Error('x'), { code: 'ECONNRESET' }) })
  }
  const result = await cli(['source', 'add', '--label', 'X', '--email', ME], { ...w.deps, fetch: down })
  assert.equal(result.code, 1)
  assert.match(result.stderr, /could not reach api\.example\.test \(ECONNRESET\); check your connection/)
})

test('setup: one guided flow, covered repos never offered, nothing sent without a yes', async (t) => {
  const w = world(t)
  const answers = ['', w.code, '', 'Laptop', 'y', 'n', 'n']
  const asked: string[] = []
  const prompt = async (q: string) => {
    asked.push(q)
    return answers.shift() ?? ''
  }
  const result = await cli(['setup'], { ...w.deps, gitEmails: async () => [ME], prompt }, { isTTY: true })
  assert.equal(result.code, 0, result.stderr + result.stdout)
  assert.match(result.stdout, /Skipped 1 repo already counted by your verified GitHub sync/)
  assert.ok(!result.stdout.includes(w.wb))
  assert.deepEqual(JSON.parse(readFileSync(configPath(w.state), 'utf8')).sources[0].repos, [w.work])
  assert.equal(w.api.calls.filter((c) => c.url.pathname === '/v1/upload').length, 1)
  assert.match(asked.join('|'), /Upload now\?/)

  const piped = await cli(['setup'], w.deps)
  assert.equal(piped.code, 2, 'setup needs a terminal')
})

test('a suspended account: sync says so instead of a bare coverage error (OGC-17)', async (t) => {
  const w = world(t, { covered: [] })
  await cli(['source', 'add', '--label', 'Laptop', '--email', ME, '--repo', w.work], w.deps)
  const suspended = fakeServer(({ url }) => (url.pathname.startsWith('/v1/upload') ? { status: 403, json: { message: 'This account is suspended' } } : undefined))
  const result = await cli(['sync'], { ...w.deps, fetch: suspended.fetch })
  assert.equal(result.code, 1)
  assert.match(result.stdout + result.stderr, /account is suspended; sign in on the website/)
})

const body = (api: ReturnType<typeof fakeServer>) => JSON.parse(api.calls.findLast((c) => c.url.pathname === '/v1/upload')?.body ?? '{"days":[]}') as { days: { date: string; value: number }[] }
const active = (api: ReturnType<typeof fakeServer>) => body(api).days.filter((d) => d.value > 0).map((d) => [d.date, d.value])

test('a locked GitHub history: only commits after its last day count, and sync says so (OGC-31)', async (t) => {
  const locked = { covered: [{ provider: 'github', host: 'github.com', until: '2026-11-18' }], locked: [] }
  const w = world(t, locked)
  commit(w.wb, { email: ME, date: '2026-11-20T10:00:00+00:00', message: 'after leaving' })
  // Even a brand new source, whose first sync sends the whole history.
  const added = await cli(['source', 'add', '--label', 'Laptop', '--email', ME, '--repo', w.wb, '--repo', w.work], w.deps)
  assert.doesNotMatch(added.stderr, /Skipped/, 'the repo counts again, so it is offered')
  const result = await cli(['sync'], w.deps)
  assert.equal(result.code, 0, result.stdout)
  assert.match(result.stdout, /1 repo: commits up to 2026-11-18 are already in your locked GitHub history, only later ones count/)
  assert.deepEqual(active(w.api), [['2026-11-19', 1], ['2026-11-20', 1]])
  assert.ok(w.api.calls.filter((c) => c.url.pathname.endsWith('/coverage')).every((c) => c.url.search === '?locked=1' && c.body === undefined))

  // Linked again: the whole repo is left out.
  const relinked = world(t, { ...GITHUB, locked: [] })
  const back = await cli(['sync'], { ...relinked.deps, stateDir: w.state, secrets: w.secrets })
  assert.match(back.stdout, /Skipped 1 repo/)
  assert.deepEqual(active(relinked.api), [['2026-11-19', 1]])
})

test('the same repos in a new source count nothing a locked source already holds (OGC-31)', async (t) => {
  const w = world(t, { covered: [], locked: [] })
  await cli(['source', 'add', '--label', 'Old', '--email', ME, '--repo', w.work], w.deps)
  await cli(['sync'], w.deps)
  assert.deepEqual(active(w.api), [['2026-11-19', 1]])

  const next = fakeServer(({ method, url }) => {
    if (url.pathname.endsWith('/coverage')) return { status: 200, json: { covered: [], locked: ['src_1', 'src_other_machine'] } }
    if (url.pathname === '/v1/sources/src_1/lock') return { status: 200, json: { locked: true } }
    if (method === 'POST' && url.pathname === '/v1/sources') return { status: 201, json: { source: { id: 'src_2' }, uploadToken: 'ogc_up_2' } }
    if (url.pathname === '/v1/upload') return { status: 200, json: {} }
    return undefined
  })
  const deps = { ...w.deps, fetch: next.fetch }
  assert.equal((await cli(['source', 'remove', 'src_1'], deps)).code, 0)
  commit(w.work, { email: ME, date: '2026-11-19T12:00:00+00:00', message: 'new, same day' })
  await cli(['source', 'add', '--label', 'New', '--email', ME, '--repo', w.work], deps)
  assert.equal((await cli(['sync'], deps)).code, 0)
  assert.deepEqual(active(next), [['2026-11-19', 1]], 'only the commit the locked source never had')

  // Its history deleted (here or on the website): the server names it no longer, and everything counts.
  const deleted = world(t, { covered: [], locked: [] })
  await cli(['sync'], { ...deps, fetch: deleted.api.fetch })
  assert.deepEqual(active(deleted.api), [['2026-11-19', 2]])
})
