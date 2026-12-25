import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Art, ART_CELLS, ArtTiming, DEFAULT_ART_TIMING, SaveArt } from '../src/index.ts'

const cells = (fill: number | null = null) => Array.from({ length: ART_CELLS }, (_, i) => (i === 0 ? 4 : fill))

test('art is 7 x 53 levels, palette colours or null, versioned', () => {
  const art = { v: 1, cells: cells() }
  assert.deepEqual(Art.parse(art), { ...art, palette: [], blank: false }, 'no own colours, over the calendar')
  assert.equal(Art.parse({ ...art, blank: true }).blank, true)
  assert.equal(Art.safeParse({ ...art, blank: 'yes' }).success, false)
  assert.equal(ART_CELLS, 371)
  const coloured = Art.parse({ v: 1, palette: ['#FF0000', '#00ff00'], cells: cells().map((c, i) => (i === 1 ? 5 : i === 2 ? 6 : c)) })
  assert.deepEqual(coloured.palette, ['#ff0000', '#00ff00'], 'stored lower case')
  assert.equal(coloured.cells[2], 6)
})

test('palette colours: #rrggbb only, at most 16, and cells may only use colours that exist', () => {
  const use = (n: number) => cells().map((c, i) => (i === 1 ? n : c))
  for (const [bad, why] of [
    [{ v: 1, palette: ['red'], cells: cells() }, 'a colour name'],
    [{ v: 1, palette: ['#fff'], cells: cells() }, 'short hex'],
    [{ v: 1, palette: ['#ff0000;x'], cells: cells() }, 'injection'],
    [{ v: 1, palette: ['url(#x)'], cells: cells() }, 'a url'],
    [{ v: 1, palette: Array(17).fill('#000000'), cells: cells() }, '17 colours'],
    [{ v: 1, palette: ['#000000'], cells: use(6) }, 'colour 2 of a 1-colour palette'],
    [{ v: 1, cells: use(5) }, 'a colour with no palette'],
    [{ v: 1, palette: Array(16).fill('#000000'), cells: use(21) }, 'past the 16th colour'],
  ] as const) {
    assert.equal(Art.safeParse(bad).success, false, why)
  }
  assert.equal(Art.safeParse({ v: 1, palette: Array(16).fill('#000000'), cells: use(20) }).success, true, 'the 16th colour')
})

test('art rejects wrong length, colours, fractions, extra keys, other versions, empty art', () => {
  for (const [bad, why] of [
    [{ v: 1, cells: cells().slice(1) }, 'too short'],
    [{ v: 1, cells: [...cells(), 1] }, 'too long'],
    [{ v: 1, cells: cells().map((c, i) => (i === 3 ? '#ff0000' : c)) }, 'a colour in a cell'],
    [{ v: 1, cells: cells().map((c, i) => (i === 3 ? -1 : c)) }, 'a negative cell'],
    [{ v: 1, cells: cells().map((c, i) => (i === 3 ? 1.5 : c)) }, 'a fraction'],
    [{ v: 1, cells: cells(), colours: ['#000000'] }, 'an extra key'],
    [{ v: 2, cells: cells() }, 'another version'],
    [{ v: 1, cells: Array(ART_CELLS).fill(null) }, 'nothing drawn'],
  ] as const) {
    assert.equal(Art.safeParse(bad).success, false, why)
  }
})

test('saving needs a short, clean title', () => {
  const art = { v: 1, cells: cells() }
  assert.equal(SaveArt.parse({ title: '  Space invader ', art }).title, 'Space invader')
  for (const title of ['', '   ', 'x'.repeat(61), 'line\nbreak']) assert.equal(SaveArt.safeParse({ title, art }).success, false, JSON.stringify(title))
})

test('timings stay within the spec bounds', () => {
  assert.deepEqual(ArtTiming.parse(DEFAULT_ART_TIMING), DEFAULT_ART_TIMING)
  for (const t of [{ ...DEFAULT_ART_TIMING, calendarHoldMs: 1999 }, { ...DEFAULT_ART_TIMING, artHoldMs: 30001 }, { ...DEFAULT_ART_TIMING, staggerMs: 4 }, { ...DEFAULT_ART_TIMING, staggerMs: 81 }]) {
    assert.equal(ArtTiming.safeParse(t).success, false, JSON.stringify(t))
  }
})
