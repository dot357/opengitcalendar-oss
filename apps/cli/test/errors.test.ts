import { test, mock } from 'node:test'
import assert from 'node:assert/strict'
import { run } from '../src/cli.ts'
import { commands } from '../src/commands/index.ts'
import { UploadError } from '../src/net/upload-error.ts'

function capture() {
  let text = ''
  return { writer: { write: (chunk: string) => (text += chunk) }, text: () => text }
}

async function failWith(error: unknown, env: NodeJS.ProcessEnv = {}) {
  const restore = mock.method(commands, 'version', () => {
    throw error
  })
  const out = capture()
  const err = capture()
  try {
    return { code: await run(['version'], out.writer, err.writer, { env }), stderr: err.text(), stdout: out.text() }
  } finally {
    restore.mock.restore()
  }
}

test('a CLI error is logged with its message and exits 1', async () => {
  const { code, stderr } = await failWith(new UploadError(503))
  assert.equal(code, 1)
  assert.match(stderr, /error: command failed: upload failed with HTTP 503 \(UploadError\)/)
})

test('an unexpected error shows its name only, never its text', async () => {
  const { code, stderr, stdout } = await failWith(new Error('LEAK_MARKER fatal: repo /home/dev/acme-secret'))
  assert.equal(code, 1)
  assert.match(stderr, /\(Error\)/)
  assert.ok(!stderr.includes('LEAK_MARKER'))
  assert.equal(stdout, '')
})

test('OGC_DEBUG=1 shows message and stack, still redacted', async () => {
  const { stderr } = await failWith(new Error('boom for dev@acme.io'), { OGC_DEBUG: '1' })
  assert.match(stderr, /boom for \[REDACTED\]/)
  assert.match(stderr, /at /)
})

test('OGC_LOG_FORMAT=json writes JSON records', async () => {
  const { stderr } = await failWith(new UploadError(500), { OGC_LOG_FORMAT: 'json' })
  const record = JSON.parse(stderr.trim()) as { level: string; err: { status: number } }
  assert.equal(record.level, 'error')
  assert.equal(record.err.status, 500)
})

test('OGC_DEBUG output masks the home directory', async () => {
  const { maskHome } = await import('../src/log/logger.ts')
  assert.equal(maskHome("EACCES: open '/home/LEAK_user/.config/x'", '/home/LEAK_user'), "EACCES: open '~/.config/x'")
  assert.equal(maskHome('{"path":"C:\\\\Users\\\\LEAK\\\\x"}', 'C:\\Users\\LEAK'), '{"path":"~\\\\x"}')
})
