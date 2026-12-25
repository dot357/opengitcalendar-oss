import { test } from 'node:test'
import assert from 'node:assert/strict'
import { serializeError } from '../src/error.ts'

test('keeps name, code, status and cause; redacts the message', () => {
  const cause = new Error('inner for x@y.io')
  const err = Object.assign(new Error('outer Bearer secret123', { cause }), { code: 'E_X', status: 502 })
  const out = serializeError(err)
  assert.equal(out.name, 'Error')
  assert.equal(out.code, 'E_X')
  assert.equal(out.status, 502)
  assert.ok(!out.message?.includes('secret123'))
  assert.ok(!out.cause?.message?.includes('x@y.io'))
  assert.equal(out.stack, undefined)
})

test('can drop the message entirely', () => {
  assert.deepEqual(serializeError(new TypeError('repo acme/secret'), { message: false }), { name: 'TypeError' })
})

test('handles thrown non-errors', () => {
  assert.deepEqual(serializeError('boom'), { name: 'NonError', message: 'boom' })
})
