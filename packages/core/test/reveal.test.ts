import { test } from 'node:test'
import assert from 'node:assert/strict'
import { type Art, ART_CELLS } from '@opengitcalendar/types'
import { mergeSources } from '../src/merge.ts'
import { artCss, renderArt, renderCalendar, renderReveal, type RevealMode } from '../src/render/calendar.ts'
import { SOURCES } from './fixtures.ts'
import { matchSnapshot } from './snapshot.ts'

const data = { days: mergeSources(SOURCES, 'merged'), kind: 'counts' as const }

/** A heart-ish block in the middle, level 4 on the edge and 0 inside; everything else transparent. */
function heart(): Art {
  const cells: (number | null)[] = Array(ART_CELLS).fill(null)
  for (let week = 20; week < 30; week++) for (let row = 1; row < 6; row++) cells[week * 7 + row] = row === 1 || row === 5 || week === 20 || week === 29 ? 4 : 0
  return { v: 1, palette: [], blank: false, cells: cells as Art['cells'] }
}

/** The SVG without the art layer, the credit, the label groups, their CSS and the accessible title: what's left must be the plain card. */
function withoutArt(svg: string): string {
  return svg
    .replace(/<g class="a"[^>]*>[\s\S]*?<\/g>\n/g, '')
    .replace(/<g class="lb">\n([\s\S]*?)<\/g>\n/g, '$1')
    .replace(/<text class="t by"[^\n]*\n/, '')
    .replace(/@keyframes ogc.*$/m, '</style>')
    .replace(/<title id="ogc-title">[^<]*<\/title>/, '')
}

for (const theme of ['light', 'auto'] as const) {
  for (const mode of ['reveal', 'outro', 'loop'] as RevealMode[]) {
    test(`snapshot: reveal ${mode} × ${theme}`, () => {
      matchSnapshot(`reveal-${mode}-${theme}.svg`, renderReveal(data, heart(), { theme, mode, artBy: 'octo' }))
    })
  }
}

test('under the art is exactly the plain calendar, so every mode settles on real data', () => {
  for (const mode of ['reveal', 'outro', 'loop'] as RevealMode[]) {
    const plain = renderCalendar(data, { theme: 'auto' }).replace(/<title id="ogc-title">[^<]*<\/title>/, '')
    assert.equal(withoutArt(renderReveal(data, heart(), { theme: 'auto', mode, artBy: 'octo' })), plain, mode)
  }
})

test('art cells: transparent cells draw nothing, the rest in theme level colours, right-aligned', () => {
  const svg = renderReveal(data, heart(), { theme: 'light', artBy: 'octo' })
  const artRects = [...svg.matchAll(/<g class="a"[^>]*>([\s\S]*?)<\/g>/g)].flatMap((m) => (m[1] as string).match(/<rect/g) ?? [])
  assert.equal(artRects.length, 10 * 5, 'only the 50 drawn cells')
  for (const m of svg.matchAll(/<g class="a"[^>]*>([\s\S]*?)<\/g>/g)) assert.doesNotMatch(m[1] as string, /<title>/, 'art cells have no day titles')
  // 53 art weeks on a 53-week grid: art week 20 is grid week 20.
  const one = renderReveal(data, { v: 1, palette: [], blank: false, cells: Array.from({ length: ART_CELLS }, (_, i) => (i === 52 * 7 ? 4 : null)) as Art['cells'] }, { theme: 'light', artBy: 'octo', end: '2026-11-21' })
  const x = Number(/<g class="a"[^>]*>\n<rect[^>]* x="(\d+)"/.exec(one)?.[1])
  const lastRealX = Math.max(...[...one.matchAll(/<rect[^>]* x="(\d+)" y="\d+" width="10"[^>]*><title>/g)].map((m) => Number(m[1])))
  assert.equal(x, lastRealX, 'art week 52 sits on the latest week')
})

test('accessible title names the artist per mode; reduced motion hides the art', () => {
  const titles = (['reveal', 'outro', 'loop'] as const).map((mode) => /<title id="ogc-title">([^<]*)</.exec(renderReveal(data, heart(), { mode, artBy: 'octo' }))?.[1])
  assert.match(titles[0] ?? '', /^Art by @octo, then the real calendar: /)
  assert.match(titles[1] ?? '', /, then art by @octo$/)
  assert.match(titles[2] ?? '', /^Art by @octo, alternating with the real calendar: /)
  const svg = renderReveal(data, heart(), { artBy: 'octo' })
  assert.match(svg, /@media \(prefers-reduced-motion:reduce\)\{\.a,\.by,\.lb\{animation:none\}\}/)
  assert.match(svg, /\.a\{opacity:0;animation:ogco 300ms ease-in-out both\}/, 'rests hidden; both-fill shows the art during the delay')
  assert.match(svg, /\.a,\.by\{pointer-events:none\}/, 'hidden art never blocks the real days\' tooltips')
})

test('timings: reveal waits the art hold, then ripples one stagger step per column', () => {
  const timing = { calendarHoldMs: 3000, artHoldMs: 2000, staggerMs: 10 }
  const delays = (mode: RevealMode) => [...renderReveal(data, heart(), { mode, artBy: 'o', timing }).matchAll(/<g class="a"[^>]*animation-delay:(\d+)ms/g)].map((m) => Number(m[1]))
  assert.deepEqual(delays('reveal').slice(0, 2), [2000 + 20 * 10, 2000 + 21 * 10])
  assert.deepEqual(delays('outro').slice(0, 1), [3000 + 20 * 10])
  assert.deepEqual(delays('loop').slice(0, 1), [200])
})

test('loop: art and calendar are each complete for their whole hold, even at the slowest stagger', () => {
  for (const timing of [{ calendarHoldMs: 3000, artHoldMs: 2000, staggerMs: 10 }, { calendarHoldMs: 2000, artHoldMs: 2000, staggerMs: 80 }]) {
    const svg = renderReveal(data, heart(), { mode: 'loop', artBy: 'o', timing })
    const sweep = 52 * timing.staggerMs
    const period = timing.calendarHoldMs + timing.artHoldMs + 2 * (sweep + 300)
    assert.match(svg, new RegExp(`\\.a\\{opacity:0;animation:ogca ${period}ms linear infinite both\\}`))
    const stops = (name: string) => [...(new RegExp(`@keyframes ${name}\\{(.*?)\\}\\}`).exec(svg)?.[1] ?? '').matchAll(/([\d.]+)%/g)].map((m) => (Number(m[1]) / 100) * period)
    const near = (actual: number | undefined, expected: number, why: string) => assert.ok(Math.abs((actual ?? NaN) - expected) < 1, `${why}: ${actual} vs ${expected}`)
    const [, start, shown, leaves, gone] = stops('ogca')
    near(start, timing.calendarHoldMs, 'the calendar holds first')
    near((leaves ?? 0) - ((shown ?? 0) + sweep), timing.artHoldMs, 'from the last column in to the first one out')
    near((gone ?? 0) + sweep, period, 'the last column is out when the next cycle starts')
    const [, labelsGo, labelsGone, labelsBack] = stops('ogcl')
    near(labelsGo, timing.calendarHoldMs, 'labels leave with the first column')
    near(labelsGone, timing.calendarHoldMs + 300, 'labels gone')
    near(labelsBack, period - 300, 'labels return with the last column')
    assert.deepEqual(stops('ogcb'), stops('ogcl'), 'the credit swaps with the labels')
  }
})

test('while art shows, the calendar labels step aside for a visible credit', () => {
  for (const hideTitle of [false, true]) {
    const svg = renderReveal(data, heart(), { artBy: 'octo', hideTitle, timing: { calendarHoldMs: 3000, artHoldMs: 2000, staggerMs: 10 } })
    const grouped = [...svg.matchAll(/<g class="lb">\n([\s\S]*?)<\/g>/g)].map((m) => m[1]).join('')
    for (const text of ['>Mon<', '>Less<', '>More<', ...(hideTitle ? [] : ['in the last year'])]) assert.ok(grouped.includes(text), text)
    assert.match(svg, /<text class="t by" aria-hidden="true"[^>]*>Art by @octo<\/text>/)
    assert.match(svg, /\.by\{opacity:0;animation:ogco 300ms ease-in-out 2520ms both\}\.lb\{animation:ogci 300ms ease-in-out 2520ms both\}/, 'swap once the last column has started to clear')
    assert.doesNotMatch(grouped, /Powered by/, 'the footer stays')
  }
  assert.doesNotMatch(renderCalendar(data, {}), /class="lb"|Art by/, 'plain cards are unchanged')
})

test('the art cannot inject markup: the handle is escaped', () => {
  const svg = renderReveal(data, heart(), { artBy: '<x>&' })
  assert.doesNotMatch(svg, /<x>/)
  assert.equal(svg.match(/Art by @&lt;x&gt;&amp;/g)?.length, 2, 'accessible title and visible credit')
})

test('palette colours are drawn as picked, the same in dark mode; levels keep switching', () => {
  const art = heart()
  const cells = [...art.cells]
  cells[20 * 7 + 1] = 5
  cells[20 * 7 + 2] = 6
  const svg = renderReveal(data, { v: 1, palette: ['#e11d48', '#facc15'], blank: false, cells }, { theme: 'auto', artBy: 'octo' })
  const art0 = /<g class="a"[^>]*>([\s\S]*?)<\/g>/.exec(svg)?.[1] ?? ''
  assert.match(art0, /<rect x="\d+" y="\d+" width="10" height="10" rx="2" fill="#e11d48"\/>/, 'no level class: dark mode leaves it alone')
  assert.match(art0, /fill="#facc15"/)
  assert.match(art0, /<rect class="c4"/, 'level cells still carry their class for dark mode')
})

test('art cells cover the day underneath up to its edge, in light and dark', () => {
  const svg = renderReveal(data, heart(), { theme: 'auto', artBy: 'octo' })
  assert.match(svg, /\.a rect\{stroke:#[0-9a-f]{3,6};stroke-width:1;paint-order:stroke\}@media \(prefers-color-scheme:dark\)\{\.a rect\{stroke:#[0-9a-f]{3,6}\}\}/)
  assert.doesNotMatch(renderReveal(data, heart(), { outline: true, artBy: 'octo' }), /\.a rect/, 'outlined cells keep their outline')
})

test('blank canvas: while the art shows, no real day does, and the grid is complete', () => {
  // 2026-11-18 is a Wednesday: the first and the last week are both partial.
  const options = { theme: 'light', artBy: 'octo', end: '2026-11-18' } as const
  const rects = (svg: string) => [...svg.matchAll(/<g class="a"[^>]*>([\s\S]*?)<\/g>/g)].flatMap((m) => [...(m[1] as string).matchAll(/ x="(\d+)" y="(\d+)"[^>]*fill="([^"]+)"/g)])
  const over = rects(renderReveal(data, heart(), options))
  const blank = rects(renderReveal(data, { ...heart(), blank: true }, options))
  assert.equal(over.length, 50)
  assert.equal(blank.length, 371, 'all 7 x 53, also where the calendar has no day')
  assert.equal(new Set(blank.map((r) => `${r[1]},${r[2]}`)).size, 371)
  assert.equal(blank.filter((r) => r[3] === '#ebedf0').length, 371 - over.filter((r) => r[3] !== '#ebedf0').length, 'clear cells are empty squares')
  const plain = renderCalendar(data, { theme: 'light', end: '2026-11-18' }).replace(/<title id="ogc-title">[^<]*<\/title>/, '')
  assert.equal(withoutArt(renderReveal(data, { ...heart(), blank: true }, options)), plain, 'the calendar underneath is untouched')
})

test('art only: the whole grid and the credit, no calendar, no motion', () => {
  const svg = renderArt({ ...heart(), palette: ['#e11d48'], cells: heart().cells.map((c) => (c === 4 ? 5 : c)) }, { theme: 'auto', artBy: 'o<x', title: 'Heart & co' })
  assert.equal(svg.match(/width="10" height="10"/g)?.length, 371)
  assert.equal(svg.match(/fill="#e11d48"/g)?.length, heart().cells.filter((c) => c === 4).length)
  assert.match(svg, /<title id="ogc-title">Heart &amp; co\. Art by @o&lt;x<\/title>/)
  assert.match(svg, />Art by @o&lt;x<\/text>/)
  assert.doesNotMatch(svg, /animation|keyframes|>Mon<|>Less<|contributions/)
})

test('the days under the art fade the other way when asked (SDK); cards are unchanged', () => {
  const timing = { calendarHoldMs: 3000, artHoldMs: 2000, staggerMs: 10 }
  assert.match(artCss('loop', timing, 53, true), /@keyframes ogcu\{0%,[\d.]+%\{opacity:1\}[\d.]+%,[\d.]+%\{opacity:0\}/)
  assert.match(artCss('reveal', timing, 53, true), /\.u\{animation:ogci 300ms ease-in-out both\}/)
  assert.match(artCss('outro', timing, 53, true), /\.u\{animation:ogco 300ms ease-in-out both\}/)
  for (const mode of ['loop', 'reveal', 'outro'] as const) assert.doesNotMatch(artCss(mode, timing, 53), /\.u\b|ogcu/)
})
