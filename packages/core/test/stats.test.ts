import { test } from 'node:test'
import assert from 'node:assert/strict'
import { computeStats, percentages } from '../src/stats.ts'

const d = (date: string, value: number) => ({ date, value })

test('totals, active days, best day (latest wins a tie)', () => {
  const s = computeStats([d('2026-11-01', 3), d('2026-11-02', 0), d('2026-11-05', 9), d('2026-11-09', 9)], '2026-11-20')
  assert.equal(s.total, 21)
  assert.equal(s.activeDays, 3)
  assert.deepEqual(s.bestDay, { date: '2026-11-09', value: 9 })
})

test('current streak counts back from today, or from yesterday when today is empty', () => {
  const days = [d('2026-11-17', 1), d('2026-11-18', 1), d('2026-11-19', 2)]
  assert.equal(computeStats(days, '2026-11-19').currentStreak, 3)
  assert.equal(computeStats(days, '2026-11-20').currentStreak, 3)
  assert.equal(computeStats(days, '2026-11-21').currentStreak, 0)
})

test('longest streak spans month and leap-day boundaries', () => {
  const days = ['2024-02-27', '2024-02-28', '2024-02-29', '2024-03-01', '2024-03-05'].map((x) => d(x, 1))
  assert.equal(computeStats(days, '2024-12-31').longestStreak, 4)
})

test('empty data', () => {
  assert.deepEqual(computeStats([], '2026-11-20'), { total: 0, activeDays: 0, currentStreak: 0, longestStreak: 0 })
})

test('percentages always add up to 100', () => {
  assert.deepEqual(percentages([1, 1, 1]), [34, 33, 33])
  assert.deepEqual(percentages([62, 28, 10]), [62, 28, 10])
  assert.deepEqual(percentages([0, 0]), [0, 0])
  for (const values of [[7, 3, 1, 1], [999, 1], [5, 5, 5, 5, 5, 5, 5]]) {
    assert.equal(percentages(values).reduce((a, b) => a + b, 0), 100, String(values))
  }
})
