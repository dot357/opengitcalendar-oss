import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderCalendar } from '../src/render/calendar.ts'
import { renderSplitBar } from '../src/render/split.ts'
import { renderStatsCard } from '../src/render/stats-card.ts'
import { SOURCE_COLORS } from '../src/render/themes.ts'
import { computeStats, streakProvenance } from '../src/stats.ts'
import { mergeSources } from '../src/merge.ts'
import { LEGEND, SOURCES } from './fixtures.ts'
import { matchSnapshot } from './snapshot.ts'

const totals = SOURCES.map((s, i) => ({
  key: s.key as string,
  label: LEGEND[i]?.label as string,
  value: s.days.reduce((sum, day) => sum + day.value, 0),
}))

test('split bar: shares, palette colours, escaped labels', () => {
  const svg = renderSplitBar([{ key: 'a', label: '<b>Work</b>', value: 62 }, { key: 'b', label: 'Personal', value: 38 }])
  assert.ok(svg.includes('&lt;b&gt;Work&lt;/b&gt; <tspan>62%</tspan>'))
  assert.ok(svg.includes('Personal <tspan>38%</tspan>'))
  assert.ok(svg.includes(`fill="${SOURCE_COLORS[0]}"`))
  assert.ok(!svg.includes('<b>'))
})

test('split bar: more than 6 sources fold into Other; zero sources render a note', () => {
  const many = Array.from({ length: 9 }, (_, i) => ({ key: `k${i}`, label: `S${i}`, value: 10 - i }))
  assert.match(renderSplitBar(many), />Other <tspan>\d+%<\/tspan>/)
  assert.match(renderSplitBar([]), /No activity yet/)
})

test('stats card: numbers and one trust badge per source', () => {
  const stats = computeStats([{ date: '2026-11-19', value: 2 }, { date: '2026-11-20', value: 5 }], '2026-11-20')
  const svg = renderStatsCard(stats, [
    { label: 'Work', provider: 'gitlab', trust: 'self-reported' },
    { label: '<i>OSS</i>', provider: 'github', trust: 'verified' },
    { label: 'Old', provider: 'git', trust: 'flagged' },
    { label: 'Lapsed', provider: 'github', trust: 'stale' },
    { label: 'Old job', provider: 'gitlab', trust: 'locked', until: '2026-12-29' },
  ])
  assert.ok(svg.includes('>7<'))
  assert.ok(svg.includes('>2 d<'))
  assert.ok(svg.includes('Work <tspan>· GitLab</tspan>'))
  assert.ok(svg.includes('&lt;i&gt;OSS&lt;/i&gt;'))
  for (const badge of ['self-reported', '✓ verified', '! flagged', '>stale<', '>verified until Dec 2026<']) assert.ok(svg.includes(badge), badge)
})

test('stats card: each streak says how much of it is verified (OGC-17 D5)', () => {
  const stats = computeStats([{ date: '2026-11-18', value: 1 }, { date: '2026-11-19', value: 2 }, { date: '2026-11-20', value: 5 }], '2026-11-20')
  const marks = (current: number, longest: number) => {
    const svg = renderStatsCard(stats, [], { verified: { currentStreak: current, longestStreak: longest } })
    return [...svg.matchAll(/y="\d+(?:\.\d+)?" style="fill:#[0-9a-f]+">([^<]+)</g)].map((m) => m[1])
  }
  assert.deepEqual(marks(3, 3), ['✓ verified', '✓ verified'])
  assert.deepEqual(marks(0, 0), ['self-reported', 'self-reported'])
  assert.deepEqual(marks(2, 1), ['2 d verified', '1 d verified'])
  assert.ok(!renderStatsCard(stats, []).includes('verified'), 'no line without the numbers')
  const empty = computeStats([], '2026-11-20')
  assert.ok(!renderStatsCard(empty, [], { verified: { currentStreak: 0, longestStreak: 0 } }).includes('self-reported'), 'no streak, no line')
})

test('streakProvenance', () => {
  assert.deepEqual(streakProvenance(0, 0), { kind: 'none' })
  assert.deepEqual(streakProvenance(5, 5), { kind: 'verified' })
  assert.deepEqual(streakProvenance(5, 0), { kind: 'self-reported' })
  assert.deepEqual(streakProvenance(5, 2), { kind: 'partial', verified: 2 })
})

test('no script or external resources in either widget', () => {
  const stats = computeStats(mergeSources(SOURCES, 'merged'), '2026-11-20')
  for (const svg of [renderSplitBar(totals), renderStatsCard(stats, [{ label: 'x', provider: 'git', trust: 'self-reported' }])]) {
    assert.ok(!/<script|href=|@import|<image|<foreignObject/i.test(svg))
  }
})

for (const theme of ['light', 'dark'] as const) {
  test(`snapshots: ${theme}`, () => {
    matchSnapshot(`split-${theme}.svg`, renderSplitBar(totals, { theme }))
    const stats = computeStats(mergeSources(SOURCES, 'merged'), '2026-11-20')
    const sources = SOURCES.map((s, i) => ({ label: LEGEND[i]?.label as string, provider: s.provider, trust: i === 0 ? ('verified' as const) : ('self-reported' as const) }))
    matchSnapshot(`stats-${theme}.svg`, renderStatsCard(stats, sources, { theme, period: 'last 12 months' }))
  })
}

test('footer: "Updated <date>" on every card only when given, from an ISO date', () => {
  const stats = computeStats([{ date: '2026-11-19', value: 3 }], '2026-12-07')
  const cards = (updated?: string) => {
    const o = updated === undefined ? {} : { updated }
    return [
      renderCalendar({ days: [{ date: '2026-11-19', value: 3 }], kind: 'counts' }, { end: '2026-12-07', ...o }),
      renderStatsCard(stats, [], o),
      renderSplitBar([{ key: 'a', label: 'A', value: 3 }], o),
    ]
  }
  for (const svg of cards('2026-12-07')) {
    assert.match(svg, />Updated 7 Dec 2026</)
    assert.match(svg, /Powered by/)
  }
  for (const svg of cards()) assert.doesNotMatch(svg, /Updated/)
  for (const svg of cards('<script>')) assert.doesNotMatch(svg, /Updated|<script>/)
})

test('stats card: a label that is the provider name shows once; identical lines are numbered', () => {
  const stats = computeStats([{ date: '2026-11-19', value: 3 }], '2026-12-07')
  const svg = renderStatsCard(stats, [
    { label: 'GitHub', provider: 'github', trust: 'verified' },
    { label: 'github', provider: 'github', trust: 'verified' },
    { label: 'GitLab', provider: 'gitlab', trust: 'verified' },
    { label: 'Laptop', provider: 'git', trust: 'self-reported' },
    { label: 'Laptop', provider: 'git', trust: 'self-reported' },
  ])
  assert.doesNotMatch(svg, /GitHub <tspan>· GitHub/)
  assert.match(svg, />GitHub</)
  assert.match(svg, />GitHub 2</)
  assert.match(svg, />GitLab</)
  assert.match(svg, />Laptop <tspan>· Git<\/tspan>/)
  assert.match(svg, />Laptop 2 <tspan>· Git<\/tspan>/)
})

test('themes: every preset has a label and tier; free ones are light, dark, auto, high contrast', async () => {
  const { THEMES, THEME_INFO } = await import('../src/render/themes.ts')
  for (const name of Object.keys(THEMES)) assert.ok(THEME_INFO[name as keyof typeof THEME_INFO], name)
  const free = Object.entries(THEME_INFO).filter(([, i]) => i.tier === 'free').map(([n]) => n).sort()
  assert.deepEqual(free, ['auto', 'dark', 'high-contrast', 'light'])
})

test('auto theme: a prefers-color-scheme block swaps background, text and level cells', () => {
  const days = [{ date: '2026-11-19', value: 3 }]
  const cal = renderCalendar({ days, kind: 'counts' }, { end: '2026-12-07', theme: 'auto' })
  assert.match(cal, /@media \(prefers-color-scheme:dark\)\{\.bg\{fill:#0d1117/)
  assert.match(cal, /\.c4\{fill:#a5b4fc\}/)
  assert.match(cal, /<rect class="c0" /)
  const stats = renderStatsCard(computeStats(days, '2026-12-07'), [], { theme: 'auto' })
  assert.match(stats, /prefers-color-scheme:dark/)
  assert.doesNotMatch(renderCalendar({ days, kind: 'counts' }, { end: '2026-12-07' }), /prefers-color-scheme|class="c0"/, 'light stays as before')
})

test('outlines: high-contrast themes always, any theme with outline; custom palette replaces colours, bad hex falls back', () => {
  const days = [{ date: '2026-11-19', value: 3 }]
  const hc = renderCalendar({ days, kind: 'counts' }, { end: '2026-12-07', theme: 'grove-high-contrast' })
  assert.match(hc, /\.o\{stroke:#1f2328;stroke-width:1\}/)
  assert.match(hc, /<rect class="o" [^>]*fill="#ffffff"/)
  assert.match(renderCalendar({ days, kind: 'counts' }, { end: '2026-12-07', theme: 'ocean', outline: true }), /\.o\{stroke:#5b7083/)
  const custom = renderCalendar(
    { days, kind: 'counts' },
    { end: '2026-12-07', palette: { background: '#101010', border: '#202020', text: '#fafafa', muted: 'nope', levels: ['#111111', '#222222', '#333333', '#444444', '#555555'] } },
  )
  assert.match(custom, /\.bg\{fill:#101010;stroke:#202020\}/)
  assert.match(custom, /fill:#656d76/, 'invalid muted falls back to Light')
  assert.match(custom, /fill="#111111"/)
})

test('calendarGrid: the same cells, levels and titles as the SVG card', async () => {
  const { calendarGrid, renderCalendar } = await import('../src/render/calendar.ts')
  const data = { days: [{ date: '2026-11-18' as const, value: 1 }, { date: '2026-11-19' as const, value: 9 }], kind: 'counts' as const }
  const grid = calendarGrid(data, { end: '2026-11-20' })
  assert.equal(grid.cells.length, 365)
  assert.equal(grid.label, '10 contributions in the last year')
  const svg = renderCalendar(data, { end: '2026-11-20' })
  const titles = [...svg.matchAll(/<rect[^>]*><title>([^<]+)<\/title>/g)].map((m) => m[1])
  assert.deepEqual(grid.cells.map((c) => c.title), titles)
  assert.equal(grid.cells.find((c) => c.date === '2026-11-19')?.level, 4)
  assert.deepEqual(grid.weekdays.map((w) => w.name), ['Mon', 'Wed', 'Fri'])
})
