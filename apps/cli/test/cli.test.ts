import { test } from 'node:test'
import assert from 'node:assert/strict'
import { run } from '../src/cli.ts'

function capture() {
  let text = ''
  return { writer: { write: (chunk: string) => (text += chunk) }, text: () => text }
}

test('version prints the package version', async () => {
  const out = capture()
  const err = capture()
  assert.equal(await run(['version'], out.writer, err.writer), 0)
  assert.match(out.text(), /^opengitcalendar \d+\.\d+\.\d+/)
})

test('unknown command exits 2 and does not echo the argument', async () => {
  const out = capture()
  const err = capture()
  assert.equal(await run(['glpat-LEAK_MARKER'], out.writer, err.writer), 2)
  assert.ok(!err.text().includes('LEAK_MARKER'))
})
