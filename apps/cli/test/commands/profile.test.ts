import { test } from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { SESSION_ACCOUNT } from '../../src/os/keychain.ts'
import { cli, ENDPOINT, fakeServer, memorySecrets } from '../helpers.ts'
import { tempDir } from '../git/fixture.ts'

function setup(t: { after: (fn: () => void) => void }, loggedIn = true) {
  const dir = tempDir()
  t.after(dir.cleanup)
  let isPublic = false
  const api = fakeServer(({ method, url, body }) => {
    if (url.pathname !== '/v1/me') return undefined
    if (method === 'PATCH') isPublic = (JSON.parse(body ?? '{}') as { public: boolean }).public
    return { status: 200, json: { handle: 'ada-lovelace', public: isPublic, showSourceLabels: false, claimed: true } }
  })
  const secrets = memorySecrets(loggedIn ? { [SESSION_ACCOUNT]: 'sess_1' } : {})
  return { api, deps: { stateDir: join(dir.path, 'state'), fetch: api.fetch, secrets } }
}

test('profile --json: handle, visibility and the card URL', async (t) => {
  const s = setup(t)
  const result = await cli(['profile', '--json'], s.deps)
  assert.equal(result.code, 0, result.stderr)
  assert.deepEqual(JSON.parse(result.stdout), {
    handle: 'ada-lovelace',
    public: false,
    claimed: true,
    cardUrl: new URL('/u/ada-lovelace/calendar.svg', ENDPOINT).href,
  })
  assert.equal(s.api.calls[0]?.headers.authorization, 'Bearer sess_1')
})

test('profile --public sends only { public: true }', async (t) => {
  const s = setup(t)
  const result = await cli(['profile', '--public', '--json'], s.deps)
  assert.equal(result.code, 0, result.stderr)
  assert.equal(s.api.calls[0]?.method, 'PATCH')
  assert.deepEqual(JSON.parse(s.api.calls[0]?.body ?? ''), { public: true })
  assert.equal((JSON.parse(result.stdout) as { public: boolean }).public, true)
})

test('profile needs a login, and --public with --private is a usage error', async (t) => {
  assert.notEqual((await cli(['profile'], setup(t, false).deps)).code, 0)
  assert.equal((await cli(['profile', '--public', '--private'], setup(t).deps)).code, 2)
})
