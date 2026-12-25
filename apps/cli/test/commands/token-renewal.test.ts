import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { SESSION_ACCOUNT, uploadAccount } from '../../src/os/keychain.ts'
import { configPath } from '../../src/state/config.ts'
import { cli, fakeServer, memorySecrets } from '../helpers.ts'
import { commit, initRepo, tempDir } from '../git/fixture.ts'

const ME = 'me@corp.test'
const OLD = `ogc_up_${'a'.repeat(43)}`
const NEW = `ogc_up_${'b'.repeat(43)}`
const DAY = 86_400_000

/** One repo, one source added through a fake server whose token expires at `expiresAt`. */
async function setup(t: { after: (fn: () => void) => void }, options: { expiresAt: string; rotate?: unknown; refuse?: boolean }) {
  const dir = tempDir()
  t.after(dir.cleanup)
  const repo = join(dir.path, 'repo')
  mkdirSync(repo, { recursive: true })
  initRepo(repo)
  commit(repo, { email: ME, date: '2026-11-18T10:00:00+00:00', message: 'x' })
  let refuse = options.refuse === true
  const api = fakeServer(({ method, url, headers }) => {
    const bearer = headers.authorization
    if (refuse && bearer === `Bearer ${OLD}`) return { status: 401, json: {} }
    if (url.pathname.endsWith('/coverage')) return { status: 200, json: { covered: [] } }
    if (method === 'POST' && url.pathname === '/v1/sources') return { status: 201, json: { source: { id: 'src_1' }, uploadToken: OLD, uploadTokenExpiresAt: options.expiresAt } }
    if (method === 'POST' && url.pathname === '/v1/sources/src_1/tokens') return { status: 201, json: { id: 't2', prefix: NEW.slice(0, 15), uploadToken: NEW, expiresAt: '2027-02-18T12:00:00.000Z' } }
    if (method === 'POST' && url.pathname === '/v1/upload/rotate') return { status: 200, json: options.rotate }
    if (method === 'POST' && url.pathname === '/v1/upload') return { status: 200, json: {} }
    return undefined
  })
  const secrets = memorySecrets({ [SESSION_ACCOUNT]: 'sess_1' })
  const deps = { stateDir: join(dir.path, 'state'), fetch: api.fetch, secrets, now: () => new Date('2026-11-20T12:00:00Z') }
  const added = await cli(['source', 'add', '--label', 'Laptop', '--email', ME, '--repo', repo], deps)
  assert.equal(added.code, 0, added.stderr)
  return { api, secrets, deps, saved: () => JSON.parse(readFileSync(configPath(deps.stateDir), 'utf8')).sources[0], expire: () => { refuse = true } }
}

test('a token far from expiry is left alone; its expiry comes from source add', async (t) => {
  const s = await setup(t, { expiresAt: new Date(Date.parse('2026-11-20T12:00:00Z') + 90 * DAY).toISOString() })
  assert.equal(s.saved().tokenExpiresAt, '2027-02-18T12:00:00.000Z')
  const result = await cli(['sync'], s.deps)
  assert.equal(result.code, 0, result.stderr)
  assert.equal(s.api.calls.filter((c) => c.url.pathname === '/v1/upload/rotate').length, 0)
})

test('in its last 30 days, sync renews the token after a good upload and stores the new one', async (t) => {
  const s = await setup(t, { expiresAt: '2026-12-10T12:00:00.000Z', rotate: { rotated: true, uploadToken: NEW, expiresAt: '2027-02-18T12:00:00.000Z' } })
  const result = await cli(['sync'], s.deps)
  assert.equal(result.code, 0, result.stderr)
  assert.equal(await s.secrets.get(uploadAccount('src_1')), NEW)
  assert.equal(s.saved().tokenExpiresAt, '2027-02-18T12:00:00.000Z')
  const order = s.api.calls.map((c) => c.url.pathname)
  assert.ok(order.indexOf('/v1/upload') < order.indexOf('/v1/upload/rotate'), 'renew only after the upload went through')
})

test('a failed renewal never fails the sync', async (t) => {
  const s = await setup(t, { expiresAt: '2026-12-10T12:00:00.000Z', rotate: 'not json object' })
  const result = await cli(['sync'], s.deps)
  assert.equal(result.code, 0, result.stderr)
  assert.equal(await s.secrets.get(uploadAccount('src_1')), OLD)
})

test('an expired token is replaced through the login, then the sync goes on', async (t) => {
  const s = await setup(t, { expiresAt: '2026-11-19T12:00:00.000Z', refuse: false })
  s.expire()
  const result = await cli(['sync'], s.deps)
  assert.equal(result.code, 0, result.stdout + result.stderr)
  assert.equal(await s.secrets.get(uploadAccount('src_1')), NEW)
  assert.equal(s.api.calls.find((c) => c.url.pathname === '/v1/sources/src_1/tokens')?.headers.authorization, 'Bearer sess_1')
  assert.equal(s.api.calls.findLast((c) => c.url.pathname === '/v1/upload')?.headers.authorization, `Bearer ${NEW}`)
})

test('an expired token without a login says how to fix it', async (t) => {
  const s = await setup(t, { expiresAt: '2026-11-19T12:00:00.000Z' })
  s.expire()
  await s.secrets.delete(SESSION_ACCOUNT)
  const result = await cli(['sync'], s.deps)
  assert.notEqual(result.code, 0)
  assert.match(result.stdout + result.stderr, /run `opengitcalendar login`, then sync again/)
})
