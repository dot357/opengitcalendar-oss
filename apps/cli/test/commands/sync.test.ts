import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { SESSION_ACCOUNT } from '../../src/os/keychain.ts'
import { configPath } from '../../src/state/config.ts'
import { ledgerPath, lockPath } from '../../src/state/paths.ts'
import { discoverRepos } from '../../src/git/discover.ts'
import { cli, fakeServer, memorySecrets } from '../helpers.ts'
import { commit, initRepo, tempDir } from '../git/fixture.ts'

const ME = 'me@corp.test'

function setup(t: { after: (fn: () => void) => void }, uploadStatus = 200) {
  const dir = tempDir()
  t.after(dir.cleanup)
  const state = join(dir.path, 'state')
  const repos = ['a', 'b'].map((name) => {
    const path = join(dir.path, 'code', name)
    mkdirSync(path, { recursive: true })
    initRepo(path)
    commit(path, { email: ME, date: '2026-11-20T10:00:00+00:00', message: name })
    return path
  })
  let n = 0
  const api = fakeServer(({ method, url }) => {
    if (method === 'POST' && url.pathname === '/v1/sources') return { status: 201, json: { source: { id: `src_${++n}` }, uploadToken: `ogc_up_${n}` } }
    if (method === 'POST' && url.pathname === '/v1/upload') return { status: uploadStatus, json: {} }
    return undefined
  })
  const secrets = memorySecrets({ [SESSION_ACCOUNT]: 'sess_1' })
  return { dir: dir.path, state, repos, api, secrets, deps: { stateDir: state, fetch: api.fetch, secrets } }
}

const uploads = (s: ReturnType<typeof setup>) => s.api.calls.filter((c) => c.url.pathname === '/v1/upload')

test('sync uploads with the source token, records lastSync and the ledger; later syncs send 30 days', async (t) => {
  const s = setup(t)
  await cli(['source', 'add', '--label', 'Work', '--email', ME, '--repo', s.repos[0] as string], s.deps)
  const first = await cli(['sync'], s.deps)
  assert.equal(first.code, 0, first.stderr)
  assert.match(first.stdout, /Work \(src_1\): sent \d+ days/)
  assert.equal(uploads(s)[0]?.headers.authorization, 'Bearer ogc_up_1')
  assert.ok(JSON.parse(readFileSync(configPath(s.state), 'utf8')).sources[0].lastSync)
  assert.ok(readFileSync(ledgerPath(s.state, 'src_1'), 'utf8').includes('2026-11-20'))

  await cli(['sync'], s.deps)
  assert.equal(JSON.parse(uploads(s)[1]?.body ?? '').days.length, 30)
})

test('dry run sends nothing and writes no ledger or lastSync', async (t) => {
  const s = setup(t)
  await cli(['source', 'add', '--label', 'Work', '--email', ME, '--repo', s.repos[0] as string], s.deps)
  const result = await cli(['sync', '--dry-run'], s.deps)
  assert.equal(result.code, 0)
  assert.match(result.stdout, /would send .* \(1 commits\)/)
  assert.match(result.stdout, /no calendar data was sent/)
  assert.equal(uploads(s).length, 0)
  assert.throws(() => readFileSync(ledgerPath(s.state, 'src_1')))
  assert.equal(JSON.parse(readFileSync(configPath(s.state), 'utf8')).sources[0].lastSync, undefined)
})

test('a missing repo makes the source incomplete: exit 4, nothing uploaded, repo named by number', async (t) => {
  const s = setup(t)
  await cli(['source', 'add', '--label', 'Work', '--email', ME, '--repo', s.repos[0] as string, '--repo', s.repos[1] as string], s.deps)
  rmSync(s.repos[1] as string, { recursive: true })
  const result = await cli(['sync'], s.deps)
  assert.equal(result.code, 4)
  assert.match(result.stdout, /not sent: repo #2 could not be read/)
  assert.ok(!result.stdout.includes(s.dir))
  assert.equal(uploads(s).length, 0)
})

test('a failed upload is reported per source with exit 1 and keeps lastSync unset', async (t) => {
  const s = setup(t, 503)
  await cli(['source', 'add', '--label', 'Work', '--email', ME, '--repo', s.repos[0] as string], s.deps)
  const result = await cli(['sync', '--json'], s.deps)
  assert.equal(result.code, 1)
  assert.equal(JSON.parse(result.stdout)[0].error, 'upload failed with HTTP 503')
  assert.equal(JSON.parse(readFileSync(configPath(s.state), 'utf8')).sources[0].lastSync, undefined)
})

test('a running sync blocks a second one', async (t) => {
  const s = setup(t)
  await cli(['source', 'add', '--label', 'Work', '--email', ME, '--repo', s.repos[0] as string], s.deps)
  writeFileSync(lockPath(s.state), '')
  const result = await cli(['sync'], s.deps)
  assert.equal(result.code, 1)
  assert.match(result.stderr, /another sync is running/)
})

test('without a keychain token the env token works only for a single source and is never stored', async (t) => {
  const s = setup(t)
  await cli(['source', 'add', '--label', 'Work', '--email', ME, '--repo', s.repos[0] as string], s.deps)
  s.secrets.data.delete('upload:src_1')
  const result = await cli(['sync'], s.deps, { env: { OGC_UPLOAD_TOKEN: 'ogc_up_env' } })
  assert.equal(result.code, 0, result.stdout)
  assert.equal(uploads(s)[0]?.headers.authorization, 'Bearer ogc_up_env')
  assert.ok(!readFileSync(configPath(s.state), 'utf8').includes('ogc_up_env'))
})

test('discover: stable numbering, paths only on a TTY, --pick adds by number', async (t) => {
  const s = setup(t)
  const root = join(s.dir, 'code')
  mkdirSync(join(root, 'node_modules', 'x', '.git'), { recursive: true })
  mkdirSync(join(root, '.hidden', 'y', '.git'), { recursive: true })
  symlinkSync(s.repos[0] as string, join(root, 'link'))
  assert.deepEqual(await discoverRepos([root]), s.repos)

  const piped = await cli(['discover', root, '--email', ME], s.deps)
  assert.equal(piped.stdout.split('\n')[0], '#1  1 commits')
  assert.ok(!piped.stdout.includes(s.dir))
  const tty = await cli(['discover', root, '--email', ME], s.deps, { isTTY: true })
  assert.ok(tty.stdout.includes(s.repos[1] as string))
  const json = await cli(['discover', root, '--email', ME, '--json'], s.deps, { isTTY: true })
  assert.deepEqual(JSON.parse(json.stdout), [{ index: 1, commits: 1 }, { index: 2, commits: 1 }])

  const viaGit = await cli(['discover', root, '--git-email', '--json'], { ...s.deps, gitEmails: async () => [ME] })
  assert.deepEqual(JSON.parse(viaGit.stdout), [{ index: 1, commits: 1 }, { index: 2, commits: 1 }], '--git-email counts like --email')
  assert.ok(!viaGit.stdout.includes(ME))

  await cli(['source', 'add', '--label', 'Work', '--email', ME], s.deps)
  const picked = await cli(['discover', root, '--add-to', 'src_1', '--pick', '2'], s.deps)
  assert.equal(picked.code, 0, picked.stderr)
  assert.deepEqual(JSON.parse(readFileSync(configPath(s.state), 'utf8')).sources[0].repos, [s.repos[1]])
  assert.equal((await cli(['discover', root, '--add-to', 'src_1', '--pick', '9'], s.deps)).code, 2)
})

test('status reports counts, never paths or emails', async (t) => {
  const s = setup(t)
  await cli(['source', 'add', '--label', 'Work', '--email', ME, '--repo', s.repos[0] as string], s.deps)
  const result = await cli(['status', '--json'], s.deps)
  assert.deepEqual(JSON.parse(result.stdout), {
    loggedIn: true,
    apiConfigured: true,
    sources: [{ sourceId: 'src_1', label: 'Work', kind: 'counts', repos: 1, emails: 1, lastSync: null }],
  })
})
