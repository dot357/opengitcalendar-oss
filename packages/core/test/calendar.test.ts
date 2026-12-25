import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mergeSources, type MergeMode } from '../src/merge.ts'
import { renderCalendar } from '../src/render/calendar.ts'
import { THEMES, type ThemeName } from '../src/render/themes.ts'
import { LEGEND, SOURCES } from './fixtures.ts'
import { SOURCE_COLORS, shade } from '../src/render/themes.ts'
import { matchSnapshot } from './snapshot.ts'

const themes = Object.keys(THEMES) as ThemeName[]
const modes: MergeMode[] = ['merged', 'dominant']

for (const theme of themes) {
  for (const mode of modes) {
    test(`snapshot: ${theme} × ${mode}`, () => {
      const svg = renderCalendar({ days: mergeSources(SOURCES, mode), kind: 'counts' }, { theme, ...(mode === 'dominant' ? { sources: LEGEND } : {}) })
      matchSnapshot(`${theme}-${mode}.svg`, svg)
    })
  }
}

test('snapshot: levels mode, Monday start, no animation', () => {
  const days = mergeSources(SOURCES, 'merged').map((d) => ({ ...d, value: Math.min(4, d.value) }))
  const svg = renderCalendar({ days, kind: 'levels' }, { theme: 'dark', weekStart: 1, animate: false })
  matchSnapshot('dark-levels-monday.svg', svg)
})

test('is pure: same input, same output', () => {
  const data = { days: mergeSources(SOURCES, 'dominant'), kind: 'counts' as const }
  assert.equal(renderCalendar(data), renderCalendar(data))
})

test('a <script> title renders as text', () => {
  const svg = renderCalendar({ days: [], kind: 'counts' }, { end: '2026-11-20', title: '<script>alert(1)</script>' })
  assert.ok(!svg.includes('<script>'))
  assert.ok(svg.includes('&lt;script&gt;alert(1)&lt;/script&gt;'))
})

test('no external resources, no script', () => {
  const svg = renderCalendar({ days: mergeSources(SOURCES, 'merged'), kind: 'counts' })
  assert.ok(!/<script|href=|url\(|@import|<image|<foreignObject/i.test(svg))
})

test('animation stays under 1.5 s and respects reduced motion', () => {
  const svg = renderCalendar({ days: mergeSources(SOURCES, 'merged'), kind: 'counts' })
  const delays = [...svg.matchAll(/animation-delay:(\d+)ms/g)].map((m) => Number(m[1]))
  assert.ok(Math.max(...delays) + 400 < 1500)
  assert.ok(svg.includes('prefers-reduced-motion:reduce'))
  assert.ok(!renderCalendar({ days: [], kind: 'counts' }, { end: '2026-11-20', animate: false }).includes('@keyframes'))
})

const cells = (svg: string) => [...svg.matchAll(/<title>[^<]* on (\d{4}-\d{2}-\d{2})<\/title>/g)].map((m) => m[1])

test('year mode covers a leap year exactly', () => {
  const dates = cells(renderCalendar({ days: [], kind: 'counts' }, { year: 2024 }))
  assert.equal(dates.length, 366)
  assert.equal(dates[0], '2024-01-01')
  assert.ok(dates.includes('2024-02-29'))
  assert.equal(dates.at(-1), '2024-12-31')
})

test('week start: Jan 1 on a Sunday sits in row 0 (Sunday start) or row 6 (Monday start)', () => {
  // 2023-01-01 was a Sunday.
  const rowOf = (svg: string) => {
    const m = /<rect x="\d+" y="(\d+)"[^>]*><title>No contributions on 2023-01-01/.exec(svg)
    return m ? Number(m[1]) : NaN
  }
  const sunday = renderCalendar({ days: [], kind: 'counts' }, { year: 2023, weekStart: 0, hideTitle: true })
  const monday = renderCalendar({ days: [], kind: 'counts' }, { year: 2023, weekStart: 1, hideTitle: true })
  const gridY = 12 + 15
  assert.equal(rowOf(sunday), gridY)
  assert.equal(rowOf(monday), gridY + 6 * 13)
})

test('rolling mode shows 365 days ending on `end`', () => {
  const dates = cells(renderCalendar({ days: [], kind: 'counts' }, { end: '2026-11-20' }))
  assert.equal(dates.length, 365)
  assert.equal(dates.at(-1), '2026-11-20')
})

test('needs end or year without data', () => {
  assert.throws(() => renderCalendar({ days: [], kind: 'counts' }), RangeError)
})

const dominant = (options: Parameters<typeof renderCalendar>[1] = {}) =>
  renderCalendar({ days: mergeSources(SOURCES, 'dominant'), kind: 'counts' }, { sources: LEGEND, ...options })

test('dominant mode: a source legend replaces Less/More, labels escaped', () => {
  const svg = renderCalendar(
    { days: mergeSources(SOURCES, 'dominant'), kind: 'counts' },
    { sources: [{ key: 'src_work', label: '<b>Work</b>' }, ...LEGEND.slice(1)] },
  )
  assert.ok(!svg.includes('>Less<'))
  assert.ok(svg.includes('&lt;b&gt;Work&lt;/b&gt;'))
  assert.ok(svg.includes('>Open source<'))
  assert.ok(svg.includes('darker = more'))
})

test('source colours are the same in every theme; level 4 is the pure colour', () => {
  for (const theme of ['light', 'dark', 'grove', 'ember'] as const) {
    const svg = dominant({ theme })
    assert.ok(svg.includes(`fill="${SOURCE_COLORS[0]}"/>`), theme)
  }
  assert.equal(shade('#0072b2', '#ebedf0', 4), '#0072b2')
  assert.notEqual(shade('#0072b2', '#ebedf0', 1), shade('#0072b2', '#161b22', 1))
})

test('a user-picked hex colour wins; anything else falls back to the palette', () => {
  const picked = dominant({ sources: [{ key: 'src_work', label: 'Work', color: 'ff00aa' }] })
  assert.ok(picked.includes('fill="#ff00aa"'))
  const bad = dominant({ sources: [{ key: 'src_work', label: 'Work', color: 'red;}' }] })
  assert.ok(bad.includes(`fill="${SOURCE_COLORS[0]}"`))
})

test('too many sources collapse into "+N more"', () => {
  const many = Array.from({ length: 30 }, (_, i) => ({ key: `k${i}`, label: `Source number ${i}` }))
  const svg = renderCalendar({ days: [], kind: 'counts' }, { end: '2026-11-20', sources: many })
  assert.match(svg, /\+\d+ more/)
})

test('Monday start keeps the first month label when it has two weeks (P3.7)', () => {
  // 2025-11-21 → 2026-11-20 with a Monday start: Dec begins in week 2.
  const svg = renderCalendar({ days: [], kind: 'counts' }, { end: '2026-11-20', weekStart: 1 })
  const months = [...svg.matchAll(/<text class="m" x="\d+" y="\d+">([A-Z][a-z]{2})<\/text>/g)].map((m) => m[1]).filter((m) => !['Mon', 'Wed', 'Fri', 'Tue', 'Thu', 'Sat', 'Sun'].includes(m as string))
  assert.equal(months[0], 'Nov')
  assert.equal(months[1], 'Dec')
})

test('tint: levels 1-4 become shades of one colour, in dark mode too; level 0 stays the theme\'s', () => {
  const days = [{ date: '2026-01-05', value: 9 }, { date: '2026-01-06', value: 1 }]
  const light = renderCalendar({ days, kind: 'counts' }, { year: 2026, tint: '#0072b2', animate: false })
  assert.match(light, /fill="#0072b2"/)
  assert.match(light, new RegExp(`fill="${THEMES.light.levels[0]}"`))
  assert.doesNotMatch(light, new RegExp(`fill="${THEMES.light.levels[4]}"`))
  const auto = renderCalendar({ days, kind: 'counts' }, { year: 2026, theme: 'auto', tint: '#0072b2', animate: false })
  const dark = THEMES.auto.dark
  assert.ok(dark !== undefined)
  assert.match(auto, new RegExp(`\\.c4\\{fill:#0072b2`))
  assert.doesNotMatch(auto, new RegExp(`\\.c4\\{fill:${dark.levels[4]}`))
  assert.equal(renderCalendar({ days, kind: 'counts' }, { year: 2026, tint: 'red', animate: false }), renderCalendar({ days, kind: 'counts' }, { year: 2026, animate: false }), 'not a hex: ignored')
})
