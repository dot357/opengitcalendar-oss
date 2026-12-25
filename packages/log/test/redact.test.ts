import { test } from 'node:test'
import assert from 'node:assert/strict'
import { redact, redactString, REDACTED } from '../src/redact.ts'

test('masks sensitive keys at any depth', () => {
  const out = redact({ user: { token: 't', email: 'a@b.co', name: 'ok' }, headers: { authorization: 'Bearer x' } })
  assert.deepEqual(out, { user: { token: REDACTED, email: REDACTED, name: 'ok' }, headers: { authorization: REDACTED } })
})

test('masks secrets inside free text', () => {
  const text = 'failed for dev@acme.io with Bearer abc.def and ghp_' + 'a'.repeat(36) + ' glpat-' + 'b'.repeat(20)
  const out = redactString(text)
  for (const leak of ['dev@acme.io', 'abc.def', 'ghp_', 'glpat-']) assert.ok(!out.includes(leak), leak)
})

test('masks secret query parameters but keeps the rest of the URL', () => {
  assert.equal(redactString('/auth/callback?code=abc&state=xyz&ok=1'), `/auth/callback?code=${REDACTED}&state=${REDACTED}&ok=1`)
})

test('leaves harmless values alone', () => {
  assert.deepEqual(redact({ count: 3, date: '2026-11-20', list: [1, 'a'] }), { count: 3, date: '2026-11-20', list: [1, 'a'] })
})
