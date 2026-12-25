import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mergeSources } from '../src/merge.ts'

const sources = [
  { provider: 'gitlab', days: [{ date: '2026-01-02', value: 3 }, { date: '2026-01-01', value: 2 }] },
  { provider: 'github', days: [{ date: '2026-01-01', value: 2 }, { date: '2026-01-03', value: 0 }] },
]

test('merged sums per day, sorted by date, no provider', () => {
  assert.deepEqual(mergeSources(sources, 'merged'), [
    { date: '2026-01-01', value: 4 },
    { date: '2026-01-02', value: 3 },
    { date: '2026-01-03', value: 0 },
  ])
})

test('dominant keeps the sum and names the busiest source; ties sort by key', () => {
  assert.deepEqual(mergeSources(sources, 'dominant'), [
    { date: '2026-01-01', value: 4, source: 'github' },
    { date: '2026-01-02', value: 3, source: 'gitlab' },
    { date: '2026-01-03', value: 0 },
  ])
})

test('dominant groups by source key, not provider: two GitHub sources stay apart', () => {
  const merged = mergeSources(
    [
      { provider: 'github', key: 'Work', days: [{ date: '2026-01-01', value: 5 }] },
      { provider: 'github', key: 'Personal', days: [{ date: '2026-01-01', value: 2 }] },
    ],
    'dominant',
  )
  assert.deepEqual(merged, [{ date: '2026-01-01', value: 7, source: 'Work' }])
})

test('overlap: an OAuth source and CLI parts count max(whole, sum of parts) per day (D13)', () => {
  const gh = (whole: boolean) => ({ group: 'github', whole })
  const merged = mergeSources(
    [
      { provider: 'github', key: 'oauth', overlap: gh(true), days: [{ date: '2026-01-01', value: 5 }, { date: '2026-01-02', value: 1 }] },
      { provider: 'github', key: 'laptop', overlap: gh(false), days: [{ date: '2026-01-01', value: 3 }, { date: '2026-01-02', value: 2 }] },
      { provider: 'github', key: 'desktop', overlap: gh(false), days: [{ date: '2026-01-02', value: 2 }] },
      { provider: 'gitlab', key: 'work', days: [{ date: '2026-01-01', value: 2 }] },
    ],
    'dominant',
  )
  assert.deepEqual(merged, [
    { date: '2026-01-01', value: 7, source: 'oauth' }, // max(5, 3) + 2
    { date: '2026-01-02', value: 4, source: 'desktop' }, // max(1, 2 + 2); ties between parts go to the key that sorts first
  ])
})

test('overlap: parts without a whole still add up, and groups stay apart', () => {
  const merged = mergeSources(
    [
      { provider: 'github', key: 'a', overlap: { group: 'github', whole: false }, days: [{ date: '2026-01-01', value: 2 }] },
      { provider: 'github', key: 'b', overlap: { group: 'github', whole: false }, days: [{ date: '2026-01-01', value: 4 }] },
      { provider: 'gitlab', key: 'c', overlap: { group: 'gitlab', whole: true }, days: [{ date: '2026-01-01', value: 3 }] },
      { provider: 'git', key: 'd', days: [{ date: '2026-01-01', value: 1 }] },
    ],
    'merged',
  )
  assert.deepEqual(merged, [{ date: '2026-01-01', value: 10 }])
})

test('overlap: two synced accounts of one provider add up; CLI parts still never double count', () => {
  const gh = (whole: boolean) => ({ group: 'github', whole })
  const merged = mergeSources(
    [
      { provider: 'github', key: 'personal', overlap: gh(true), days: [{ date: '2026-01-01', value: 3 }, { date: '2026-01-02', value: 1 }] },
      { provider: 'github', key: 'work', overlap: gh(true), days: [{ date: '2026-01-01', value: 2 }, { date: '2026-01-02', value: 1 }] },
      { provider: 'github', key: 'laptop', overlap: gh(false), days: [{ date: '2026-01-01', value: 4 }, { date: '2026-01-02', value: 6 }] },
    ],
    'dominant',
  )
  assert.deepEqual(merged, [
    { date: '2026-01-01', value: 5, source: 'personal' }, // max(3 + 2, 4)
    { date: '2026-01-02', value: 6, source: 'laptop' }, // max(1 + 1, 6)
  ])
})
