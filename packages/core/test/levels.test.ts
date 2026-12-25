import { test } from 'node:test'
import assert from 'node:assert/strict'
import { asLevels, toLevels } from '../src/levels.ts'

const day = (n: number, value: number) => ({ date: `2026-01-${String(n).padStart(2, '0')}`, value })

test('all zero days are level 0', () => {
  const levels = toLevels([day(1, 0), day(2, 0)])
  assert.deepEqual([...levels.values()], [0, 0])
})

test('one spike does not pale the other days', () => {
  const days = [day(1, 1), day(2, 2), day(3, 3), day(4, 4), day(5, 100)]
  assert.deepEqual([...toLevels(days).values()], [1, 1, 2, 3, 4])
})

test('uniform activity is full colour, not the palest shade', () => {
  const levels = toLevels([day(1, 5), day(2, 5), day(3, 5), day(4, 0)])
  assert.deepEqual([...levels.values()], [4, 4, 4, 0])
})

test('quartiles spread a range over levels 1-4', () => {
  const days = Array.from({ length: 8 }, (_, i) => day(i + 1, i + 1))
  assert.deepEqual([...toLevels(days).values()], [1, 1, 2, 2, 3, 3, 4, 4])
})

test('levels-only sources are clamped to 0-4', () => {
  assert.deepEqual([...asLevels([day(1, 9), day(2, 2), day(3, 0)]).values()], [4, 2, 0])
})
