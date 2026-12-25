import { test } from 'node:test'
import assert from 'node:assert/strict'
import { RECENT_DAYS, buildPayload, lastDates, localDate } from '../../src/sync/payload.ts'

test('lastDates ends on today, oldest first, across a month end', () => {
  assert.deepEqual(lastDates('2026-12-02', 4), ['2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02'])
})

test('localDate uses the local calendar', () => {
  assert.match(localDate(new Date()), /^\d{4}-\d{2}-\d{2}$/)
})

const counts = [
  { date: '2025-03-01', value: 2 },
  { date: '2026-11-20', value: 5 },
  { date: '2026-11-24', value: 1 }, // after "today": dropped until it is today
]

test('first sync sends full history plus the zero-filled recent window', () => {
  const payload = buildPayload({ sourceId: 'src_1', kind: 'counts', counts, today: '2026-11-22', firstSync: true })
  assert.equal(payload.days[0]?.date, '2025-03-01')
  assert.equal(payload.days.length, 1 + RECENT_DAYS)
  assert.deepEqual(payload.days.find((d) => d.date === '2026-11-20'), { date: '2026-11-20', value: 5 })
  assert.equal(payload.days.find((d) => d.date === '2026-11-21')?.value, 0)
  assert.ok(!payload.days.some((d) => d.date > '2026-11-22'))
})

test('later syncs send exactly the recent window, zeros included', () => {
  const payload = buildPayload({ sourceId: 'src_1', kind: 'counts', counts, today: '2026-11-22', firstSync: false })
  assert.equal(payload.days.length, RECENT_DAYS)
  assert.equal(payload.days.at(-1)?.date, '2026-11-22')
  assert.deepEqual(Object.keys(payload).sort(), ['days', 'sourceId'])
})

test('levels sources send 0-4 computed over the whole history', () => {
  const many = Array.from({ length: 20 }, (_, i) => ({ date: lastDates('2026-11-22', 20)[i] as string, value: i + 1 }))
  const payload = buildPayload({ sourceId: 'src_1', kind: 'levels', counts: many, today: '2026-11-22', firstSync: false })
  assert.ok(payload.days.every((d) => d.value >= 0 && d.value <= 4))
  assert.equal(payload.days.at(-1)?.value, 4)
})
