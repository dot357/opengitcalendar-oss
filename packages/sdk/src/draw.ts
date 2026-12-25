import { type Art, artCellAt, type CalendarGrid, type GridCell } from '@opengitcalendar/core'

const SVG = 'http://www.w3.org/2000/svg'
const LEFT = 28
const TOP = 16
const WEEKS = 53

export interface DrawOptions {
  cellSize: number
  gap: number
  radius: number
}

/**
 * The grid as an SVG built with DOM calls: geometry in attributes, colours
 * from CSS (.cell[data-level] → --ogc-level-N). No inline style attributes
 * and no innerHTML, so a strict CSP allows it.
 *
 * With `art`, its cells are drawn over the days they cover. Both sit in a
 * group per week (.a and .u, data-w) that the art's stylesheet animates.
 */
export function drawGrid(doc: Document, grid: CalendarGrid, o: DrawOptions, art?: Art): { svg: SVGSVGElement; cells: Map<string, SVGRectElement> } {
  const step = o.cellSize + o.gap
  const width = LEFT + grid.weeks * step - o.gap
  const height = TOP + 7 * step - o.gap
  const svg = doc.createElementNS(SVG, 'svg')
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`)
  svg.setAttribute('width', String(width))
  svg.setAttribute('height', String(height))
  svg.setAttribute('part', 'grid')
  svg.setAttribute('role', 'img')
  svg.setAttribute('tabindex', '0')
  svg.setAttribute('aria-label', `${grid.label}. Use the arrow keys to read each day.`)
  const text = (x: number, y: number, value: string) => {
    const t = doc.createElementNS(SVG, 'text')
    t.setAttribute('x', String(x))
    t.setAttribute('y', String(y))
    t.setAttribute('aria-hidden', 'true')
    t.textContent = value
    labels.append(t)
  }
  const labels = group(doc, 'lb')
  svg.append(labels)
  // A month label needs about 3 characters of room; one that would hang off the right edge is dropped.
  const labelRoom = 22
  for (const m of grid.months) {
    const x = LEFT + m.week * step
    if (x + labelRoom <= width) text(x, TOP - 5, m.name)
  }
  for (const d of grid.weekdays) text(0, TOP + d.row * step + o.cellSize - 1, d.name)
  const cells = new Map<string, SVGRectElement>()
  const under = new Map<number, SVGGElement>()
  const over = new Map<number, SVGGElement>()
  const week = (groups: Map<number, SVGGElement>, name: string, w: number) => {
    const g = groups.get(w) ?? group(doc, name, w)
    groups.set(w, g)
    return g
  }
  for (const c of grid.cells) {
    const r = doc.createElementNS(SVG, 'rect')
    r.setAttribute('class', 'cell')
    r.setAttribute('part', 'cell')
    place(r, LEFT + c.week * step, TOP + c.row * step, o)
    r.setAttribute('data-level', String(c.level))
    r.setAttribute('data-date', c.date)
    cells.set(c.date, r)
    if (art === undefined || artCellAt(art, grid.weeks, c.week, c.row) === null) svg.append(r)
    else week(under, 'u', c.week).append(r)
  }
  if (art !== undefined) {
    const days = new Set(grid.cells.map((c) => c.week * 7 + c.row))
    for (let w = 0; w < grid.weeks; w++) {
      for (let row = 0; row < 7; row++) {
        const value = artCellAt(art, grid.weeks, w, row)
        // Only a blank canvas has squares where the calendar has no day.
        if (value !== null && (art.blank || days.has(w * 7 + row))) week(over, 'a', w).append(artRect(doc, art, value, LEFT + w * step, TOP + row * step, o))
      }
    }
    svg.append(...under.values(), ...over.values())
  }
  return { svg, cells }
}

/** Only the art, cropped to its 53 x 7 grid: no days, no labels. */
export function drawArt(doc: Document, art: Art, label: string, o: DrawOptions): SVGSVGElement {
  const step = o.cellSize + o.gap
  const width = WEEKS * step - o.gap
  const height = 7 * step - o.gap
  const svg = doc.createElementNS(SVG, 'svg')
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`)
  svg.setAttribute('width', String(width))
  svg.setAttribute('height', String(height))
  svg.setAttribute('part', 'grid')
  svg.setAttribute('role', 'img')
  svg.setAttribute('aria-label', label)
  for (let i = 0; i < WEEKS * 7; i++) svg.append(artRect(doc, art, art.cells[i] ?? 0, Math.floor(i / 7) * step, (i % 7) * step, o))
  return svg
}

function group(doc: Document, name: string, week?: number): SVGGElement {
  const g = doc.createElementNS(SVG, 'g')
  g.setAttribute('class', name)
  if (week !== undefined) g.setAttribute('data-w', String(week))
  return g
}

function place(r: SVGRectElement, x: number, y: number, o: DrawOptions): void {
  r.setAttribute('x', String(x))
  r.setAttribute('y', String(y))
  r.setAttribute('width', String(o.cellSize))
  r.setAttribute('height', String(o.cellSize))
  r.setAttribute('rx', String(o.radius))
}

/** 0-4 follow the theme (CSS); 5 and up are the art's own colours, the same in light and dark. */
function artRect(doc: Document, art: Art, value: number, x: number, y: number, o: DrawOptions): SVGRectElement {
  const r = doc.createElementNS(SVG, 'rect')
  r.setAttribute('class', 'art')
  r.setAttribute('part', 'art')
  place(r, x, y, o)
  const own = art.palette[value - 5]
  if (own === undefined) r.setAttribute('data-level', String(value))
  else r.setAttribute('fill', own)
  return r
}

/**
 * The week and row under a point in the grid's own units (viewBox), or
 * undefined between cells and outside the grid. Pointer positions are mapped
 * to these units first, so the grid can be scaled.
 */
export function cellAtPoint(x: number, y: number, o: DrawOptions, weeks: number): { week: number; row: number } | undefined {
  const step = o.cellSize + o.gap
  const week = Math.floor((x - LEFT) / step)
  const row = Math.floor((y - TOP) / step)
  const inside = x - LEFT - week * step <= o.cellSize && y - TOP - row * step <= o.cellSize
  return week >= 0 && week < weeks && row >= 0 && row < 7 && inside ? { week, row } : undefined
}

/** A visitor's doodle square over the cell at week/row, in a theme colour (1-4). Never sent anywhere. */
export function doodleRect(doc: Document, week: number, row: number, level: number, o: DrawOptions): SVGRectElement {
  const r = doc.createElementNS(SVG, 'rect')
  r.setAttribute('class', 'doodle')
  r.setAttribute('part', 'doodle')
  place(r, LEFT + week * (o.cellSize + o.gap), TOP + row * (o.cellSize + o.gap), o)
  r.setAttribute('data-level', String(level))
  return r
}

/** The neighbouring cell for an arrow key, or undefined at the edge. */
export function step(grid: CalendarGrid, from: GridCell, key: string): GridCell | undefined {
  const [dw, dr] = key === 'ArrowLeft' ? [-1, 0] : key === 'ArrowRight' ? [1, 0] : key === 'ArrowUp' ? [0, -1] : key === 'ArrowDown' ? [0, 1] : [0, 0]
  if (dw === 0 && dr === 0) return undefined
  return grid.cells.find((c) => c.week === from.week + dw && c.row === from.row + dr)
}
