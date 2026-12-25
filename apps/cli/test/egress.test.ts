import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { SESSION_ACCOUNT } from '../src/os/keychain.ts'
import { cli, fakeServer, memorySecrets } from './helpers.ts'
import { commit, git, initRepo, tempDir } from './git/fixture.ts'

/**
 * The product promise, end to end (P5.3, EGRESS-01..05): every private string
 * in a real repo carries LEAK_MARKER. After login state, source add, discover,
 * sync --dry-run --json, sync and status, no marker may appear in any request
 * (URL, header, body), in stdout or stderr (piped, as an agent sees it), or in
 * the ledger. Only config.json may hold the email and repo path.
 */
const MARK = 'LEAK_MARKER'
const EMAIL = `${MARK}_me@corp.test`

function walkFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? walkFiles(path) : [path]
  })
}

test('nothing private leaves the machine or reaches stdout/stderr', async (t) => {
  const dir = tempDir()
  t.after(dir.cleanup)
  const state = join(dir.path, 'state')
  const root = join(dir.path, `${MARK}_workspace`)
  const repo = join(root, `${MARK}_secret-project`)
  mkdirSync(repo, { recursive: true })
  initRepo(repo)
  git(repo, ['checkout', '-q', '-b', `${MARK}_branch`])
  git(repo, ['remote', 'add', 'origin', `https://${MARK}_host.corp/${MARK}_group/repo.git`])
  commit(repo, { email: EMAIL, name: `${MARK}_name`, message: `${MARK}_message fix login`, date: '2026-11-20T10:00:00+01:00' })
  commit(repo, { email: EMAIL, name: `${MARK}_name`, message: `${MARK}_message 2`, date: '2026-11-21T23:30:00-05:00' })
  commit(repo, { email: `${MARK}_colleague@corp.test`, message: `${MARK}_theirs`, date: '2026-11-21T10:00:00+00:00' })

  const api = fakeServer(({ method, url }) => {
    if (method === 'POST' && url.pathname === '/v1/sources') return { status: 201, json: { source: { id: 'src_e2e' }, uploadToken: 'ogc_up_tok' } }
    if (method === 'POST' && url.pathname === '/v1/upload') return { status: 200, json: { inserted: 1 } }
    return undefined
  })
  const deps = { stateDir: state, fetch: api.fetch, secrets: memorySecrets({ [SESSION_ACCOUNT]: 'sess_1' }) }
  const outputs: string[] = []
  const step = async (argv: string[], expected = 0) => {
    const result = await cli(argv, deps)
    assert.equal(result.code, expected, `${argv.join(' ')}: ${result.stderr}`)
    outputs.push(result.stdout, result.stderr)
    return result
  }

  await step(['source', 'add', '--label', 'Work', '--email', EMAIL, '--repo', repo])
  await step(['discover', root, '--email', EMAIL])
  await step(['discover', root, '--json'])
  const dry = await step(['sync', '--dry-run', '--json'])
  const [payload] = JSON.parse(dry.stdout)
  assert.equal(payload.sourceId, 'src_e2e')
  assert.equal(payload.days.find((d: { date: string }) => d.date === '2026-11-20').value, 1)
  assert.equal(payload.days.find((d: { date: string }) => d.date === '2026-11-21').value, 1)
  await step(['sync'])
  await step(['sync', '--json'])
  await step(['status'])
  await step(['status', '--json'])
  await step(['source', 'list'])

  const uploads = api.calls.filter((c) => c.url.pathname === '/v1/upload')
  assert.equal(uploads.length, 2)
  assert.deepEqual(JSON.parse(uploads[0]?.body ?? ''), payload, 'the dry run shows exactly what is sent')
  for (const call of api.calls) {
    const wire = `${call.method} ${call.url.href} ${JSON.stringify(call.headers)} ${call.body ?? ''}`
    assert.ok(!wire.includes(MARK), `request leaks: ${wire}`)
    assert.ok(!wire.includes(dir.path), `request leaks a path: ${wire}`)
  }
  for (const text of outputs) {
    assert.ok(!text.includes(MARK), `output leaks: ${text}`)
    assert.ok(!text.includes(dir.path), `output leaks a path: ${text}`)
  }
  for (const file of walkFiles(state)) {
    if (file.endsWith('config.json')) continue
    assert.ok(!readFileSync(file).toString('latin1').includes(MARK), `state file leaks: ${file}`)
  }
})
