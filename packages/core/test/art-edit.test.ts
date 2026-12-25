import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Art, MAX_ART_COLORS } from '@opengitcalendar/types'
import { area, cellAt, cellIndex, compact, type Drawing, emptyDrawing, line, mirrored, paint, record, redo, shadeCells, shadesOf, startHistory, undo, useColor } from '../src/art/edit.ts'
import { COLOR_SETS } from '../src/art/palettes.ts'

test('paint changes only the given cells, never the input, and ignores cells off the grid', () => {
  const blank = emptyDrawing()
  const one = paint(blank, [0, 370, 371, -1], 4)
  assert.deepEqual([one.cells[0], one.cells[370], one.cells.length], [4, 4, 371])
  assert.equal(blank.cells[0], null)
  assert.equal(paint(one, [0], 4), one, 'nothing changed: the same drawing, so no undo step')
})

test('a fast drag paints every cell between two points', () => {
  assert.deepEqual(line(cellIndex(2, 3), cellIndex(5, 3)).map(cellAt), [2, 3, 4, 5].map((week) => ({ week, row: 3 })))
  assert.deepEqual(line(cellIndex(4, 4), cellIndex(2, 2)).map(cellAt), [4, 3, 2].map((n) => ({ week: n, row: n })))
  assert.deepEqual(line(9, 9), [9])
})

test('mirror swaps left and right; the middle week is its own mirror', () => {
  assert.deepEqual(cellAt(mirrored(cellIndex(0, 2))), { week: 52, row: 2 })
  assert.equal(mirrored(cellIndex(26, 5)), cellIndex(26, 5))
})

test('fill stays inside a closed shape and does not wrap from one column to the next', () => {
  const box = []
  for (let w = 10; w <= 14; w++) for (let r = 1; r <= 5; r++) if (w === 10 || w === 14 || r === 1 || r === 5) box.push(cellIndex(w, r))
  const drawn = paint(emptyDrawing(), box, 4)
  assert.equal(area(drawn.cells, cellIndex(12, 3)).length, 9)
  assert.equal(area(drawn.cells, 0).length, 371 - box.length - 9)
  const wall = paint(emptyDrawing(), Array.from({ length: 7 }, (_, r) => cellIndex(1, r)), 4)
  assert.equal(area(wall.cells, 0).length, 7, 'column 0 only')
})

test('colours: reused, added, and an unused one makes room when the palette is full', () => {
  let d: Drawing = emptyDrawing()
  const first = useColor(d, '#FF0000')
  assert.deepEqual([first?.value, first?.drawing.palette], [5, ['#ff0000']])
  assert.equal(useColor(first?.drawing as Drawing, '#ff0000')?.value, 5)
  for (let i = 0; i < MAX_ART_COLORS; i++) {
    const c = useColor(d, `#0000${i.toString(16).padStart(2, '0')}`)
    d = paint(c?.drawing as Drawing, [i], c?.value as number)
  }
  assert.equal(useColor(d, '#ffffff'), undefined, 'all 16 in use')
  const freed = useColor(paint(d, [3], null), '#ffffff')
  assert.equal(freed?.value, 8)
  assert.equal(freed?.drawing.palette.length, MAX_ART_COLORS)
})

test('shades run dark to light around the colour itself', () => {
  const s = shadesOf('#3B82F6')
  assert.equal(s.length, 5)
  assert.equal(s[2], '#3b82f6')
  const light = s.map((c) => [1, 3, 5].reduce((sum, at) => sum + Number.parseInt(c.slice(at, at + 2), 16), 0))
  assert.deepEqual(light, [...light].sort((a, b) => a - b))
  for (const c of s) assert.match(c, /^#[0-9a-f]{6}$/)
  assert.deepEqual(shadesOf('#000000').length, 3, 'black has no darker shades')
})

test('shading moves each cell one step and wraps; other cells start at the ink', () => {
  const shades = shadesOf('#3b82f6')
  const color = (d: Drawing, i: number) => d.palette[(d.cells[i] as number) - 5]
  let d = shadeCells(emptyDrawing(), [0, 0], shades, '#3b82f6').drawing
  assert.equal(color(d, 0), shades[2], 'first click: the colour itself, once even if listed twice')
  const seen = []
  for (let n = 0; n < 5; n++) {
    d = shadeCells(d, [0, 1], shades, '#3b82f6').drawing
    seen.push(color(d, 0))
  }
  assert.deepEqual(seen, [shades[3], shades[4], shades[0], shades[1], shades[2]])
  assert.equal(color(d, 1), shades[1], 'cell 1 started one click later')
  const levels = shadeCells(paint(emptyDrawing(), [0], 4), [0, 1], [4, 3, 2, 1], 4).drawing
  assert.deepEqual(levels.cells.slice(0, 2), [3, 4], 'theme levels shade too, without using the palette')
})

test('shading with a full palette changes nothing and says so', () => {
  let d: Drawing = emptyDrawing()
  for (let i = 0; i < MAX_ART_COLORS; i++) {
    const c = useColor(d, `#0000${i.toString(16).padStart(2, '0')}`)
    d = paint(c?.drawing as Drawing, [i], c?.value as number)
  }
  const out = shadeCells(d, [40], shadesOf('#3b82f6'), '#3b82f6')
  assert.deepEqual([out.full, out.drawing.cells[40]], [true, null])
})

test('compact drops unused colours and keeps every cell its colour', () => {
  const d = { ...paint(paint(emptyDrawing(), [0], 7), [1], 5), palette: ['#aaaaaa', '#bbbbbb', '#cccccc'] }
  const out = compact(paint(d, [2], 3))
  assert.deepEqual([out.palette, out.cells.slice(0, 4)], [['#aaaaaa', '#cccccc'], [6, 5, 3, null]])
  assert.ok(Art.safeParse({ v: 1, ...out }).success)
})

test('undo and redo; a new step drops redo; history is bounded', () => {
  let h = record(record(startHistory('a'), 'b'), 'c')
  h = undo(h)
  assert.equal(h.present, 'b')
  assert.equal(redo(h).present, 'c')
  assert.equal(redo(record(h, 'd')).present, 'd')
  assert.equal(record(h, 'b'), h, 'no change, no step')
  assert.equal(undo(startHistory('x')).present, 'x')
  let long = startHistory(0)
  for (let i = 1; i <= 150; i++) long = record(long, i)
  assert.equal(long.past.length, 100)
})

test('colour sets fit in a palette and are valid', () => {
  for (const set of COLOR_SETS) {
    assert.ok(set.colors.length <= MAX_ART_COLORS)
    for (const c of set.colors) assert.match(c, /^#[0-9a-f]{6}$/)
  }
  assert.equal(new Set(COLOR_SETS.map((s) => s.id)).size, COLOR_SETS.length)
})
