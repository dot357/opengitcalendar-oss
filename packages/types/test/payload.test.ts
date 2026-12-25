import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Payload } from '../src/payload.ts'

const valid = { sourceId: 'src_1', days: [{ date: '2026-11-20', value: 3 }] }

test('accepts date -> value per source', () => {
  assert.deepEqual(Payload.parse(valid), valid)
})

test('rejects any extra key on the payload', () => {
  assert.throws(() => Payload.parse({ ...valid, repo: 'acme/secret' }))
})

test('rejects any extra key on a day', () => {
  const day = { date: '2026-11-20', value: 3, message: 'fix: secret' }
  assert.throws(() => Payload.parse({ ...valid, days: [day] }))
})

test('rejects non-ISO dates, negative and fractional values', () => {
  for (const day of [
    { date: '20-11-2026', value: 1 },
    { date: '2026-11-20T10:00:00Z', value: 1 },
    { date: '2026-11-20', value: -1 },
    { date: '2026-11-20', value: 1.5 },
  ]) {
    assert.throws(() => Payload.parse({ ...valid, days: [day] }))
  }
})

test('rejects a source id that looks like a path or URL', () => {
  assert.throws(() => Payload.parse({ ...valid, sourceId: 'gitlab.acme.com/team/repo' }))
})
