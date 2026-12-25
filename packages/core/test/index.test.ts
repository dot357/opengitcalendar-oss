import { test } from 'node:test'
import assert from 'node:assert/strict'

test('core entry point loads', async () => {
  const core = await import('../src/index.ts')
  assert.equal(typeof core, 'object')
})
