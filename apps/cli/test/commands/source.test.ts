import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { SESSION_ACCOUNT } from '../../src/os/keychain.ts'
import { configPath } from '../../src/state/config.ts'
import { ledgerPath } from '../../src/state/paths.ts'
import { cli, fakeServer, memorySecrets } from '../helpers.ts'
import { tempDir } from '../git/fixture.ts'

function setup(t: { after: (fn: () => void) => void }, options: { failCreate?: boolean; empty?: boolean } = {}) {
  const dir = tempDir()
  t.after(dir.cleanup)
  const state = join(dir.path, 'state')
  const repo = join(dir.path, 'LEAK_MARKER_repo')
  mkdirSync(repo)
  const api = fakeServer(({ method, url }) => {
    if (method === 'POST' && url.pathname === '/v1/sources') {
      if (options.failCreate === true) return { status: 500, json: {} }
      return { status: 201, json: { source: { id: 'src_abc', provider: 'git', label: 'Work', kind: 'counts' }, uploadToken: 'ogc_up_SECRET_MARKER' } }
    }
    if (method === 'POST' && url.pathname === '/v1/sources/src_abc/lock') return { status: 200, json: { locked: options.empty !== true } }
    if (method === 'DELETE' && url.pathname === '/v1/sources/src_abc') return { status: 204 }
    return undefined
  })
  const secrets = memorySecrets({ [SESSION_ACCOUNT]: 'sess_1' })
  return { state, repo, api, secrets, deps: { stateDir: state, fetch: api.fetch, secrets } }
}

const addArgs = (repo: string) => ['source', 'add', '--label', 'Work', '--email', 'LEAK_MARKER_me@corp.test', '--repo', repo]

test('source add sends only provider, label and kind; the token goes to the keychain', async (t) => {
  const s = setup(t)
  const result = await cli(addArgs(s.repo), s.deps)
  assert.equal(result.code, 0, result.stderr)
  const coverage = s.api.calls.filter((c) => c.url.pathname === '/v1/sources/coverage')
  assert.ok(coverage.every((c) => c.method === 'GET' && c.body === undefined), 'the coverage check sends nothing')
  const writes = s.api.calls.filter((c) => c.url.pathname !== '/v1/sources/coverage')
  assert.equal(writes.length, 1)
  const call = writes[0]
  assert.equal(call?.headers.authorization, 'Bearer sess_1')
  assert.deepEqual(JSON.parse(call?.body ?? ''), { provider: 'git', label: 'Work', kind: 'counts' })
  assert.equal(s.secrets.data.get('upload:src_abc'), 'ogc_up_SECRET_MARKER')
  assert.ok(!(result.stdout + result.stderr).includes('SECRET_MARKER'))
  assert.ok(!(result.stdout + result.stderr).includes('LEAK_MARKER'))

  const config = JSON.parse(readFileSync(configPath(s.state), 'utf8'))
  assert.deepEqual(config.sources, [{ sourceId: 'src_abc', label: 'Work', kind: 'counts', emails: ['leak_marker_me@corp.test'], repos: [s.repo] }])
  assert.ok(!readFileSync(configPath(s.state), 'utf8').includes('SECRET_MARKER'))
})

test('source add needs a login, an email and an existing repo dir', async (t) => {
  const s = setup(t)
  assert.equal((await cli(addArgs(s.repo), { ...s.deps, secrets: memorySecrets() })).code, 3)
  assert.equal((await cli(['source', 'add', '--label', 'Work', '--repo', s.repo], s.deps)).code, 2)
  const missing = await cli(addArgs(join(s.repo, 'nope')), s.deps)
  assert.equal(missing.code, 2)
  assert.ok(!missing.stderr.includes('LEAK_MARKER'))
  assert.equal(s.api.calls.length, 0)
})

test('a label that looks like a path gets a warning', async (t) => {
  const s = setup(t)
  const result = await cli(['source', 'add', '--label', 'gitlab.corp/team/app', '--email', 'a@b.c', '--repo', s.repo], s.deps)
  assert.equal(result.code, 0)
  assert.match(result.stderr, /warning: the label is sent/)
})

test('if the keychain fails, the new source is deleted again', async (t) => {
  const s = setup(t)
  const secrets = { ...memorySecrets({ [SESSION_ACCOUNT]: 'sess_1' }), set: async () => { throw new Error('no keychain') } }
  const result = await cli(addArgs(s.repo), { ...s.deps, secrets })
  assert.equal(result.code, 1)
  assert.deepEqual(s.api.calls.map((c) => `${c.method} ${c.url.pathname}`), ['GET /v1/sources/coverage', 'POST /v1/sources', 'DELETE /v1/sources/src_abc'])
})

test('list: paths and emails only on a TTY without --json (D11)', async (t) => {
  const s = setup(t)
  await cli(addArgs(s.repo), s.deps)
  const piped = await cli(['source', 'list'], s.deps)
  const json = await cli(['source', 'list', '--json'], s.deps, { isTTY: true })
  const tty = await cli(['source', 'list'], s.deps, { isTTY: true })
  for (const result of [piped, json]) assert.ok(!result.stdout.includes('LEAK_MARKER'), result.stdout)
  assert.deepEqual(JSON.parse(json.stdout), [{ sourceId: 'src_abc', label: 'Work', kind: 'counts', repos: 1, emails: 1, lastSync: null }])
  assert.match(tty.stdout, /#1 .*LEAK_MARKER_repo/)
})

test('remove locks on the server and keeps the ledger; --delete-history erases both, also later', async (t) => {
  const s = setup(t)
  await cli(addArgs(s.repo), s.deps)
  mkdirSync(join(s.state, 'ledger'), { recursive: true })
  writeFileSync(ledgerPath(s.state, 'src_abc'), '{"version":1,"days":{}}')
  const result = await cli(['source', 'remove', 'src_abc'], s.deps)
  assert.equal(result.code, 0, result.stderr)
  assert.match(result.stdout, /stays on your calendar, locked.*source remove src_abc --delete-history/)
  const last = () => `${s.api.calls.at(-1)?.method} ${s.api.calls.at(-1)?.url.pathname}`
  assert.equal(last(), 'POST /v1/sources/src_abc/lock')
  assert.equal(s.api.calls.at(-1)?.body, undefined, 'the id is all it sends')
  assert.equal(s.secrets.data.has('upload:src_abc'), false)
  assert.deepEqual(JSON.parse(readFileSync(configPath(s.state), 'utf8')).sources, [])
  assert.ok(readFileSync(ledgerPath(s.state, 'src_abc')), 'the ledger stays: it stops double counting')
  assert.equal((await cli(['source', 'remove', 'src_abc'], s.deps)).code, 2, 'already removed here')
  assert.equal((await cli(['source', 'remove', '../src_abc', '--delete-history'], s.deps)).code, 2)

  const erased = await cli(['source', 'remove', 'src_abc', '--delete-history'], s.deps)
  assert.equal(erased.code, 0, erased.stderr)
  assert.match(erased.stdout, /deleted its history/)
  assert.equal(last(), 'DELETE /v1/sources/src_abc')
  assert.throws(() => readFileSync(ledgerPath(s.state, 'src_abc')))
})

test('remove: a source without history leaves nothing behind', async (t) => {
  const s = setup(t, { empty: true })
  await cli(addArgs(s.repo), s.deps)
  mkdirSync(join(s.state, 'ledger'), { recursive: true })
  writeFileSync(ledgerPath(s.state, 'src_abc'), '{"version":1,"days":{}}')
  const result = await cli(['source', 'remove', 'src_abc'], s.deps)
  assert.equal(result.code, 0, result.stderr)
  assert.match(result.stdout, /had no history/)
  assert.equal(s.secrets.data.has('upload:src_abc'), false)
  assert.throws(() => readFileSync(ledgerPath(s.state, 'src_abc')))
  assert.deepEqual(JSON.parse(readFileSync(configPath(s.state), 'utf8')).sources, [])
})

test('repos and emails can be edited locally without the network', async (t) => {
  const s = setup(t)
  await cli(addArgs(s.repo), s.deps)
  const calls = s.api.calls.length
  assert.equal((await cli(['source', 'emails', 'src_abc', 'add', 'Second@corp.test'], s.deps)).code, 0)
  assert.equal((await cli(['source', 'repos', 'src_abc', 'remove', s.repo], s.deps)).code, 0)
  assert.equal((await cli(['source', 'emails', 'src_abc', 'remove', 'leak_marker_me@corp.test', 'second@corp.test'], s.deps)).code, 2)
  const source = JSON.parse(readFileSync(configPath(s.state), 'utf8')).sources[0]
  assert.deepEqual(source.emails, ['leak_marker_me@corp.test', 'second@corp.test'])
  assert.deepEqual(source.repos, [])
  assert.equal(s.api.calls.length, calls)
})

test('a server error creating the source stores nothing', async (t) => {
  const s = setup(t, { failCreate: true })
  const result = await cli(addArgs(s.repo), s.deps)
  assert.equal(result.code, 1)
  assert.match(result.stderr, /HTTP 500/)
  assert.equal(s.secrets.data.size, 1)
})

test('source add --git-email: email from local git config, never printed; --json output has no email', async (t) => {
  const s = setup(t)
  const seen: (readonly string[])[] = []
  const result = await cli(['source', 'add', '--label', 'Work', '--git-email', '--repo', s.repo, '--json'], {
    ...s.deps,
    gitEmails: async (repos) => {
      seen.push(repos)
      return ['leak_marker_me@corp.test']
    },
  })
  assert.equal(result.code, 0, result.stderr)
  assert.deepEqual(seen, [[s.repo]])
  assert.deepEqual(JSON.parse(result.stdout), { sourceId: 'src_abc', label: 'Work', kind: 'counts', repos: 1, emails: 1 })
  assert.ok(!/LEAK_MARKER/i.test(result.stdout + result.stderr))
  const config = JSON.parse(readFileSync(configPath(s.state), 'utf8')) as { sources: { emails: string[] }[] }
  assert.deepEqual(config.sources[0]?.emails, ['leak_marker_me@corp.test'])
  const body = JSON.stringify(s.api.calls)
  assert.ok(!/leak_marker_me/i.test(body), 'the email never goes to the server')
})

test('source add --git-email without a git email is a usage error that creates nothing', async (t) => {
  const s = setup(t)
  const result = await cli(['source', 'add', '--label', 'Work', '--git-email'], { ...s.deps, gitEmails: async () => [] })
  assert.equal(result.code, 2)
  assert.match(result.stderr, /no user\.email in your git config/)
  assert.equal(s.api.calls.length, 0)
})
