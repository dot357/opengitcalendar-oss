import { test } from 'node:test'
import assert from 'node:assert/strict'
import { SESSION_ACCOUNT } from '../../src/os/keychain.ts'
import { resolveEndpoint } from '../../src/state/config.ts'
import { cli, fakeServer, memorySecrets } from '../helpers.ts'
import { tempDir } from '../git/fixture.ts'

const deviceCode = {
  device_code: 'dev_SECRET_MARKER',
  user_code: 'ABCD-EFGH',
  verification_uri: 'https://api.example.test/device',
  verification_uri_complete: 'https://api.example.test/device?user_code=ABCD-EFGH',
  expires_in: 60,
  interval: 5,
}

function server(polls: { status: number; json: unknown }[]) {
  let i = 0
  return fakeServer(({ method, url }) => {
    if (method === 'POST' && url.pathname === '/api/auth/device/code') return { status: 200, json: deviceCode }
    if (method === 'POST' && url.pathname === '/api/auth/device/token') return polls[Math.min(i++, polls.length - 1)]
    if (method === 'POST' && url.pathname === '/api/auth/sign-out') return { status: 200, json: { success: true } }
    return undefined
  })
}

const pending = { status: 400, json: { error: 'authorization_pending' } }

test('device login polls until approved and stores the session only in the keychain', async (t) => {
  const dir = tempDir()
  t.after(dir.cleanup)
  const api = server([pending, { status: 400, json: { error: 'slow_down' } }, { status: 200, json: { access_token: 'sess_SECRET_MARKER', token_type: 'Bearer' } }])
  const secrets = memorySecrets()
  const result = await cli(['login'], { stateDir: dir.path, fetch: api.fetch, secrets })
  assert.equal(result.code, 0, result.stderr)
  assert.match(result.stdout, /ABCD-EFGH/)
  assert.match(result.stdout, /Logged in/)
  assert.equal(secrets.data.get(SESSION_ACCOUNT), 'sess_SECRET_MARKER')
  assert.ok(!(result.stdout + result.stderr).includes('SECRET_MARKER'))

  const [code, ...tokens] = api.calls
  assert.deepEqual(JSON.parse(code?.body ?? ''), { client_id: 'opengitcalendar-cli' })
  assert.equal(tokens.length, 3)
  assert.deepEqual(JSON.parse(tokens[0]?.body ?? ''), {
    grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
    device_code: 'dev_SECRET_MARKER',
    client_id: 'opengitcalendar-cli',
  })
})

test('a denied login fails and stores nothing', async (t) => {
  const dir = tempDir()
  t.after(dir.cleanup)
  const secrets = memorySecrets()
  const result = await cli(['login'], { stateDir: dir.path, fetch: server([{ status: 400, json: { error: 'access_denied' } }]).fetch, secrets })
  assert.equal(result.code, 1)
  assert.match(result.stderr, /denied/)
  assert.equal(secrets.data.size, 0)
})

test('an expired code stops polling', async (t) => {
  const dir = tempDir()
  t.after(dir.cleanup)
  const api = server([pending])
  const result = await cli(['login'], { stateDir: dir.path, fetch: api.fetch, secrets: memorySecrets() })
  assert.equal(result.code, 1)
  assert.match(result.stderr, /expired/)
  assert.ok(api.calls.length <= 1 + 60 / 5)
})

test('login --json prints the code for an agent; no browser unless --open', async (t) => {
  const dir = tempDir()
  t.after(dir.cleanup)
  const opened: string[] = []
  const api = server([{ status: 200, json: { access_token: 'sess_x' } }])
  const result = await cli(['login', '--json'], { stateDir: dir.path, fetch: api.fetch, secrets: memorySecrets(), openUrl: async (u) => void opened.push(u) })
  assert.equal(result.code, 0)
  assert.equal(JSON.parse(result.stdout.split('\n}\n')[0] + '}').userCode, 'ABCD-EFGH')
  assert.equal(opened.length, 0)
  await cli(['login', '--open'], { stateDir: dir.path, fetch: api.fetch, secrets: memorySecrets(), openUrl: async (u) => void opened.push(u) })
  assert.deepEqual(opened, [deviceCode.verification_uri_complete])
})

test('logout signs out and forgets the session', async (t) => {
  const dir = tempDir()
  t.after(dir.cleanup)
  const api = server([])
  const secrets = memorySecrets({ [SESSION_ACCOUNT]: 'sess_1', 'upload:src_1': 'up_1' })
  const result = await cli(['logout'], { stateDir: dir.path, fetch: api.fetch, secrets })
  assert.equal(result.code, 0)
  assert.equal(api.calls[0]?.headers.authorization, 'Bearer sess_1')
  assert.equal(secrets.data.has(SESSION_ACCOUNT), false)
  assert.equal(secrets.data.get('upload:src_1'), 'up_1')
})

test('an unusable OGC_API_URL is a clear error', async (t) => {
  const dir = tempDir()
  t.after(dir.cleanup)
  const result = await cli(['login'], { stateDir: dir.path, fetch: server([]).fetch, secrets: memorySecrets() }, { env: { OGC_API_URL: 'not a url' } as unknown as NodeJS.ProcessEnv })
  assert.equal(result.code, 1)
  assert.match(result.stderr, /OGC_API_URL/)
})

test('without OGC_API_URL or a config endpoint, the CLI talks to the hosted service', () => {
  const config = { version: 1 as const, sources: [] }
  assert.equal(resolveEndpoint(config, {}).href, 'https://opengitcalendar.com/')
  assert.equal(resolveEndpoint({ ...config, endpoint: 'https://self.example.test' }, {}).host, 'self.example.test')
  assert.equal(resolveEndpoint(config, { OGC_API_URL: 'http://127.0.0.1:3000' }).host, '127.0.0.1:3000')
})

test('an unknown option is a usage error that does not echo it', async (t) => {
  const dir = tempDir()
  t.after(dir.cleanup)
  const result = await cli(['login', '--glpat-LEAK_MARKER'], { stateDir: dir.path, secrets: memorySecrets() })
  assert.equal(result.code, 2)
  assert.ok(!result.stderr.includes('LEAK_MARKER'))
})
