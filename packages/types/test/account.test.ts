import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CreateSource, Handle, ProfileUpdate } from '../src/account.ts'

test('handles: lower-case, digits, single inner dashes, 1-39 chars', () => {
  for (const ok of ['a', 'dot357', 'open-git', 'a'.repeat(39)]) assert.ok(Handle.safeParse(ok).success, ok)
  for (const bad of ['', '-a', 'a-', 'a--b', 'Upper', 'a_b', 'a'.repeat(40), '../x', 'a b']) {
    assert.ok(!Handle.safeParse(bad).success, bad)
  }
})

test('profile update rejects unknown keys', () => {
  assert.ok(!ProfileUpdate.safeParse({ handle: 'x', email: 'a@b.c' }).success)
})

test('create source: strict, label trimmed and bounded, kind defaults to counts', () => {
  assert.deepEqual(CreateSource.parse({ provider: 'git', label: '  Work laptop ' }), {
    provider: 'git',
    label: 'Work laptop',
    kind: 'counts',
  })
  assert.ok(!CreateSource.safeParse({ provider: 'git', label: 'x', repo: 'acme/secret' }).success)
  assert.ok(!CreateSource.safeParse({ provider: 'svn', label: 'x' }).success)
  assert.ok(!CreateSource.safeParse({ provider: 'git', label: 'x'.repeat(61) }).success)
})

test('card query: invalid values count as absent, unknown params are dropped', async () => {
  const { CardQuery } = await import('../src/account.ts')
  assert.deepEqual(CardQuery.parse({ theme: 'dark', year: '2025', week_start: '1', hide_title: 'true', radius: '9', bg: 'x'.repeat(50), evil: '<script>' }), {
    theme: 'dark',
    year: 2025,
    week_start: 1,
    hide_title: true,
    radius: undefined,
    bg: undefined,
  })
  assert.deepEqual(CardQuery.parse({ theme: 'neon', mode: 'stacked' }), { theme: undefined, mode: undefined })
})
