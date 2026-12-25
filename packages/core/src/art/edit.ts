import { ART_PALETTE_BASE, ART_ROWS, ART_WEEKS, type ArtCell, MAX_ART_COLORS } from '@opengitcalendar/types'

/**
 * Painting calendar art (OGC-8 P4): pure functions over the 7 x 53 cells, used
 * by the editor and later by the SDK. Nothing here mutates its input.
 */
export interface Drawing {
  palette: readonly string[]
  cells: readonly ArtCell[]
}

export const emptyDrawing = (): Drawing => ({ palette: [], cells: Array<ArtCell>(ART_ROWS * ART_WEEKS).fill(null) })

export const cellIndex = (week: number, row: number): number => week * ART_ROWS + row
export const cellAt = (index: number): { week: number; row: number } => ({ week: Math.floor(index / ART_ROWS), row: index % ART_ROWS })

/** The same cell on the other side of the middle column (week 26). */
export const mirrored = (index: number): number => {
  const { week, row } = cellAt(index)
  return cellIndex(ART_WEEKS - 1 - week, row)
}

/** Sets the cells to `value`; the same drawing back when nothing changes. */
export function paint(drawing: Drawing, indices: Iterable<number>, value: ArtCell): Drawing {
  let cells: ArtCell[] | undefined
  for (const i of indices) {
    if (i < 0 || i >= drawing.cells.length || drawing.cells[i] === value) continue
    cells ??= [...drawing.cells]
    cells[i] = value
  }
  return cells === undefined ? drawing : { ...drawing, cells }
}

/** Every cell on the straight line between two cells, so a fast drag leaves no gaps. */
export function line(from: number, to: number): number[] {
  const a = cellAt(from)
  const b = cellAt(to)
  const steps = Math.max(Math.abs(b.week - a.week), Math.abs(b.row - a.row))
  if (steps === 0) return [from]
  return Array.from({ length: steps + 1 }, (_, s) =>
    cellIndex(Math.round(a.week + ((b.week - a.week) * s) / steps), Math.round(a.row + ((b.row - a.row) * s) / steps)),
  )
}

/** The connected area (up, down, left, right) that has the same value as the start cell. */
export function area(cells: readonly ArtCell[], start: number): number[] {
  const target = cells[start]
  if (target === undefined) return []
  const seen = new Set([start])
  for (const i of seen) {
    const { week, row } = cellAt(i)
    for (const [w, r] of [[week - 1, row], [week + 1, row], [week, row - 1], [week, row + 1]] as const) {
      if (w < 0 || w >= ART_WEEKS || r < 0 || r >= ART_ROWS) continue
      const next = cellIndex(w, r)
      if (cells[next] === target) seen.add(next)
    }
  }
  return [...seen]
}

/**
 * The cell value for a colour, adding it to the palette if it is new. A full
 * palette gives up a colour no cell uses; undefined when all 16 are in use.
 */
export function useColor(drawing: Drawing, color: string): { drawing: Drawing; value: number } | undefined {
  const wanted = color.toLowerCase()
  const at = drawing.palette.indexOf(wanted)
  if (at !== -1) return { drawing, value: ART_PALETTE_BASE + at }
  if (drawing.palette.length < MAX_ART_COLORS) {
    return { drawing: { ...drawing, palette: [...drawing.palette, wanted] }, value: ART_PALETTE_BASE + drawing.palette.length }
  }
  const used = new Set(drawing.cells)
  const free = drawing.palette.findIndex((_, i) => !used.has(ART_PALETTE_BASE + i))
  if (free === -1) return undefined
  return { drawing: { ...drawing, palette: drawing.palette.map((c, i) => (i === free ? wanted : c)) }, value: ART_PALETTE_BASE + free }
}

const mix = (color: string, target: 0 | 255, amount: number): string =>
  '#' +
  [1, 3, 5]
    .map((at) => {
      const c = Number.parseInt(color.slice(at, at + 2), 16)
      return Math.round(c + (target - c) * amount).toString(16).padStart(2, '0')
    })
    .join('')

/** A #rrggbb colour with two darker and two lighter shades, dark to light. Black and white have fewer. */
export function shadesOf(color: string): string[] {
  const c = color.toLowerCase()
  return [...new Set([mix(c, 0, 0.5), mix(c, 0, 0.25), c, mix(c, 255, 0.35), mix(c, 255, 0.65)])]
}

/** What to paint with: a theme level (0-4) or a #rrggbb colour. */
export type Ink = number | string

/**
 * Shading: a cell that already has one of the `shades` moves to the next one
 * (after the last comes the first); any other cell gets `ink`. A shade that
 * finds no room in a full palette leaves its cells as they are.
 */
export function shadeCells(drawing: Drawing, indices: Iterable<number>, shades: readonly Ink[], ink: Ink): { drawing: Drawing; full: boolean } {
  const groups = new Map<Ink, number[]>()
  for (const i of new Set(indices)) {
    const c = drawing.cells[i]
    if (c === undefined) continue
    const now = c === null ? undefined : c < ART_PALETTE_BASE ? c : drawing.palette[c - ART_PALETTE_BASE]
    const at = now === undefined ? -1 : shades.indexOf(now)
    const next = at === -1 ? ink : (shades[(at + 1) % shades.length] as Ink)
    groups.set(next, [...(groups.get(next) ?? []), i])
  }
  let out = drawing
  let full = false
  for (const [next, cells] of groups) {
    const slot = typeof next === 'number' ? { drawing: out, value: next } : useColor(out, next)
    if (slot === undefined) full = true
    else out = paint(slot.drawing, cells, slot.value)
  }
  return { drawing: out, full }
}

/** The drawing with only the palette colours its cells use, ready to save. */
export function compact(drawing: Drawing): { palette: string[]; cells: ArtCell[] } {
  const used = [...new Set(drawing.cells)].filter((c): c is number => c !== null && c >= ART_PALETTE_BASE).sort((a, b) => a - b)
  const moved = new Map(used.map((old, i) => [old, ART_PALETTE_BASE + i]))
  return {
    palette: used.map((c) => drawing.palette[c - ART_PALETTE_BASE] as string),
    cells: drawing.cells.map((c) => (c === null ? null : (moved.get(c) ?? c))),
  }
}

/** Undo and redo. `present` is what is on screen. */
export interface History<T> {
  past: readonly T[]
  present: T
  future: readonly T[]
}

const MAX_UNDO = 100

export const startHistory = <T>(present: T): History<T> => ({ past: [], present, future: [] })

/** A new step; it drops the redo steps. No step when nothing changed. */
export function record<T>(history: History<T>, next: T): History<T> {
  if (next === history.present) return history
  return { past: [...history.past, history.present].slice(-MAX_UNDO), present: next, future: [] }
}

export function undo<T>(history: History<T>): History<T> {
  const previous = history.past.at(-1)
  if (previous === undefined) return history
  return { past: history.past.slice(0, -1), present: previous, future: [history.present, ...history.future] }
}

export function redo<T>(history: History<T>): History<T> {
  const [next, ...future] = history.future
  if (next === undefined) return history
  return { past: [...history.past, history.present], present: next, future }
}
