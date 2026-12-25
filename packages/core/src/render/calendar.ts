import { type Art, ART_PALETTE_BASE, ART_ROWS, ART_WEEKS, type ArtMode, type ArtTiming, DEFAULT_ART_TIMING, type IsoDate } from '@opengitcalendar/types'
import { fromDayNumber, month, toDayNumber, weekday } from '../days.ts'
import { asLevels, toLevels } from '../levels.ts'
import type { MergedDay } from '../merge.ts'
import { escapeXml } from './escape.ts'
import { FOOTER_HEIGHT, footerCss, modeCss, poweredBy } from './frame.ts'
import { type Palette, parseColor, PROVIDER_LEVELS, resolveTheme, shade, SOURCE_COLORS, type Theme, type ThemeName, type ThemeOverrides } from './themes.ts'

export interface CalendarData {
  /** One entry per day; days not listed count as 0. `source` only matters in dominant mode. */
  days: readonly MergedDay[]
  /** counts: values are daily counts (levels via quartiles). levels: values are already 0-4. */
  kind: 'counts' | 'levels'
}

export interface RenderOptions {
  theme?: ThemeName
  colors?: ThemeOverrides
  /** Theme "custom": the owner's own palette; replaces the named theme's colours. */
  palette?: Palette
  /** Outline every cell (any theme; high-contrast themes always have it). */
  outline?: boolean
  /** Calendar year to show. Without it: the 53 weeks ending on `end`. */
  year?: number
  /** Last day shown in rolling mode. Default: the latest day in the data. */
  end?: IsoDate
  /** 0 = Sunday (GitHub), 1 = Monday. Default 0. */
  weekStart?: 0 | 1
  /** Replaces the generated title. Escaped. */
  title?: string
  hideTitle?: boolean
  hideLegend?: boolean
  /** Cell corner radius in px, 0-5. Default 2. */
  radius?: number
  /** CSS fade-in by column. Default true; always off under prefers-reduced-motion. */
  animate?: boolean
  /**
   * Dominant mode: the sources, in legend order. Each colours its cells (shade =
   * intensity) and gets a legend entry with its label (escaped). `color` is a
   * hex the user picked; otherwise the colour-blind-safe SOURCE_COLORS by order.
   */
  sources?: readonly LegendSource[]
  /** ISO date of the owner's latest sync or upload; shown as "Updated 7 Dec 2026" in the footer. */
  updated?: string
  /**
   * One colour (hex) for levels 1-4, shaded toward the theme's empty cell, in
   * light and dark mode. The profile breakdown draws each source in its colour.
   */
  tint?: string
}

export interface LegendSource {
  key: string
  label: string
  color?: string
}

const CELL = 10
const GAP = 3
const STEP = CELL + GAP
const PAD = 12
const DAY_LABEL_WIDTH = 28
const TITLE_HEIGHT = 22
const MONTH_HEIGHT = 15
const LEGEND_HEIGHT = 24
const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif"
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
/** Fade-in: total stays under 1.5 s (spec 03). */
const FADE_MS = 400
const STAGGER_TOTAL_MS = 1000

/** One cell of the grid: its column (week) and row (0 = the first weekday shown). */
export interface GridCell {
  week: number
  row: number
  date: IsoDate
  /** 0-4, the same level the SVG card draws. */
  level: number
  value: number
  /** "3 contributions on 2026-11-19", the card's cell title. */
  title: string
}

export interface CalendarGrid {
  weeks: number
  cells: GridCell[]
  months: { week: number; name: string }[]
  /** The weekday labels the card shows (Mon, Wed, Fri) and their rows. */
  weekdays: { row: number; name: string }[]
  /** "123 contributions in the last year", the card's title. */
  label: string
}

/**
 * The calendar without any drawing: which day sits where and at which level.
 * The SDK (OGC-8) draws it with DOM calls and CSS variables; the numbers and
 * levels are the same as renderCalendar's for the same input.
 */
export function calendarGrid(data: CalendarData, options: Pick<RenderOptions, 'year' | 'end' | 'weekStart'> = {}): CalendarGrid {
  const weekStart = options.weekStart ?? 0
  const [from, to] = range(data, options)
  const inRange = data.days.filter((d) => {
    const n = toDayNumber(d.date)
    return n >= from && n <= to
  })
  const levels = data.kind === 'levels' ? asLevels(inRange) : toLevels(inRange)
  const byDate = new Map(inRange.map((d) => [d.date, d]))
  const gridStart = from - ((weekday(from) - weekStart + 7) % 7)
  const weeks = Math.floor((to - gridStart) / 7) + 1
  const cells: GridCell[] = []
  for (let w = 0; w < weeks; w++) {
    for (let row = 0; row < 7; row++) {
      const n = gridStart + w * 7 + row
      if (n < from || n > to) continue
      const date = fromDayNumber(n)
      const value = byDate.get(date)?.value ?? 0
      cells.push({ week: w, row, date, level: levels.get(date) ?? 0, value, title: cellTitle(data.kind, date, value) })
    }
  }
  const weekdays: { row: number; name: string }[] = []
  for (let row = 0; row < 7; row++) {
    const dow = (row + weekStart) % 7
    if (dow === 1 || dow === 3 || dow === 5) weekdays.push({ row, name: WEEKDAYS[dow] as string })
  }
  return { weeks, cells, months: monthLabels(gridStart, from, weeks), weekdays, label: defaultTitle(data.kind, inRange, levels, options.year) }
}

/** Renders the calendar as a self-contained SVG string. Pure: same input, same output. */
export function renderCalendar(data: CalendarData, options: RenderOptions = {}): string {
  return draw(data, options, undefined)
}

/**
 * reveal: the art first, then it clears column by column onto the real calendar (ends on real data).
 * outro: the real calendar first, then the art builds up over it.
 * loop: calendar, art, calendar, … forever (spec 05); CSS only, so it plays in a README image.
 */
export type RevealMode = ArtMode

export interface RevealOptions extends RenderOptions {
  mode?: RevealMode
  /** The art's author, for the accessible title ("Art by @handle"). */
  artBy: string
  timing?: ArtTiming
}

/**
 * The calendar with an art layer over it (OGC-8/OGC-10). The real calendar is
 * drawn exactly as renderCalendar draws it; the art is a separate layer of
 * cells on top, in the theme's level colours, that fades by column. A null art
 * cell draws nothing, so the real day shows through. While art is on screen
 * the calendar's own labels (title, months, weekdays, legend) are hidden and
 * "Art by @handle" shows instead, so art is never read as activity. Under
 * prefers-reduced-motion the art layer is hidden: the plain calendar.
 */
export function renderReveal(data: CalendarData, art: Art, options: RevealOptions): string {
  return draw(data, options, { art, mode: options.mode ?? 'reveal', artBy: options.artBy, timing: options.timing ?? DEFAULT_ART_TIMING })
}

export type ArtCardOptions = Pick<RenderOptions, 'theme' | 'colors' | 'palette' | 'outline' | 'radius'> & { artBy: string; title: string }

/**
 * Only the art, cropped to its grid: no calendar, no labels, no motion. Clear
 * cells are empty squares. The credit stays, so it never reads as activity.
 */
export function renderArt(art: Art, options: ArtCardOptions): string {
  const theme = resolveTheme(options.theme ?? 'light', options.colors ?? {}, options.palette, options.outline === true)
  const radius = clamp(options.radius ?? 2, 0, 5)
  const width = PAD + ART_WEEKS * STEP - GAP + PAD
  const height = PAD + ART_ROWS * STEP - GAP + PAD + FOOTER_HEIGHT
  const by = `Art by @${options.artBy}`
  const cells: string[] = []
  for (let week = 0; week < ART_WEEKS; week++) {
    for (let row = 0; row < ART_ROWS; row++) cells.push(artRect(theme, art, art.cells[week * ART_ROWS + row] ?? 0, PAD + week * STEP, PAD + row * STEP, radius))
  }
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="ogc-title">`,
    `<title id="ogc-title">${escapeXml(`${options.title}. ${by}`)}</title>`,
    `<style>${css(theme, false)}</style>`,
    `<rect class="bg" x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="6"/>`,
    ...cells,
    `<text class="pb" x="${PAD}" y="${height - 8}">${escapeXml(by)}</text>`,
    poweredBy(width, height),
    '</svg>',
  ].join('\n')
}

/** 0-4: the theme's level colour (switches with dark mode); 5+: the art's own fixed colour. */
function artRect(theme: Theme, art: Art, cell: number, x: number, y: number, radius: number): string {
  const own = cell >= ART_PALETTE_BASE ? art.palette[cell - ART_PALETTE_BASE] : undefined
  const cls = cellClass(theme, own === undefined ? cell : undefined)
  return `<rect${cls} x="${x}" y="${y}" width="${CELL}" height="${CELL}" rx="${radius}" fill="${own === undefined ? theme.levels[cell] : escapeXml(own)}"/>`
}

interface ArtLayer {
  art: Art
  mode: RevealMode
  artBy: string
  timing: ArtTiming
}

/** One column's art fade, in or out. */
const ART_FADE_MS = 300

function draw(data: CalendarData, options: RenderOptions, layer: ArtLayer | undefined): string {
  const resolved = resolveTheme(options.theme ?? 'light', options.colors ?? {}, options.palette, options.outline === true)
  const tint = options.tint === undefined ? undefined : parseColor(options.tint)
  const theme = tint === undefined ? resolved : tinted(resolved, tint)
  const weekStart = options.weekStart ?? 0
  const radius = clamp(options.radius ?? 2, 0, 5)
  const animate = options.animate ?? true
  const [from, to] = range(data, options)

  const inRange = data.days.filter((d) => {
    const n = toDayNumber(d.date)
    return n >= from && n <= to
  })
  const levels = data.kind === 'levels' ? asLevels(inRange) : toLevels(inRange)
  const byDate = new Map(inRange.map((d) => [d.date, d]))

  const gridStart = from - ((weekday(from) - weekStart + 7) % 7)
  const weeks = Math.floor((to - gridStart) / 7) + 1

  const showTitle = options.hideTitle !== true
  const showLegend = options.hideLegend !== true
  const sourceColors = resolveSourceColors(options.sources ?? [])
  const gridX = PAD + DAY_LABEL_WIDTH
  const gridY = PAD + (showTitle ? TITLE_HEIGHT : 0) + MONTH_HEIGHT
  const width = gridX + weeks * STEP - GAP + PAD
  const height = gridY + 7 * STEP - GAP + (showLegend ? LEGEND_HEIGHT : 0) + PAD + FOOTER_HEIGHT

  const label = options.title ?? defaultTitle(data.kind, inRange, levels, options.year)
  const a11yLabel = layer === undefined ? label : artLabel(layer.mode, layer.artBy, label)

  const parts: string[] = []
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="ogc-title">`,
    `<title id="ogc-title">${escapeXml(a11yLabel)}</title>`,
    `<style>${css(theme, animate)}${layer === undefined ? '' : artCss(layer.mode, layer.timing, weeks) + artEdgeCss(theme)}</style>`,
    `<rect class="bg" x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="6"/>`,
  )
  // With art, the calendar's labels are grouped so they can step aside for it.
  const labels = (lines: string[]) => (layer === undefined ? lines : ['<g class="lb">', ...lines, '</g>'])
  const head: string[] = []
  if (showTitle) {
    head.push(`<text class="t" x="${PAD}" y="${PAD + 14}">${escapeXml(label)}</text>`)
  }

  for (const { week, name } of monthLabels(gridStart, from, weeks)) {
    head.push(`<text class="m" x="${gridX + week * STEP}" y="${gridY - 5}">${name}</text>`)
  }

  for (let row = 0; row < 7; row++) {
    const dow = (row + weekStart) % 7
    if (dow === 1 || dow === 3 || dow === 5) {
      head.push(`<text class="m" x="${PAD}" y="${gridY + row * STEP + CELL - 1}">${WEEKDAYS[dow]}</text>`)
    }
  }
  parts.push(...labels(head))
  if (layer !== undefined) {
    // Where the title was, or on the month row when the title is hidden.
    const [x, y] = showTitle ? [PAD, PAD + 14] : [gridX, gridY - 5]
    parts.push(`<text class="t by" aria-hidden="true" x="${x}" y="${y}">Art by @${escapeXml(layer.artBy)}</text>`)
  }

  for (let w = 0; w < weeks; w++) {
    const delay = weeks > 1 ? Math.round((w / (weeks - 1)) * STAGGER_TOTAL_MS) : 0
    parts.push(animate ? `<g class="w" style="animation-delay:${delay}ms">` : '<g>')
    const artCells: string[] = []
    for (let row = 0; row < 7; row++) {
      const n = gridStart + w * 7 + row
      const artLevel = layer === undefined ? null : artCellAt(layer.art, weeks, w, row)
      // A blank canvas is a full grid: it also has the squares the calendar has no day for.
      if (layer !== undefined && artLevel !== null && (layer.art.blank || (n >= from && n <= to))) {
        artCells.push(artRect(theme, layer.art, artLevel, gridX + w * STEP, gridY + row * STEP, radius))
      }
      if (n < from || n > to) continue
      const date = fromDayNumber(n)
      const level = levels.get(date) ?? 0
      const day = byDate.get(date)
      const fill = cellColor(theme, level, day?.source, sourceColors)
      const cls = cellClass(theme, fill === theme.levels[level] ? level : undefined)
      parts.push(
        `<rect${cls} x="${gridX + w * STEP}" y="${gridY + row * STEP}" width="${CELL}" height="${CELL}" rx="${radius}" fill="${fill}">` +
          `<title>${escapeXml(cellTitle(data.kind, date, day?.value ?? 0))}</title></rect>`,
      )
    }
    if (artCells.length > 0) parts.push(`<g class="a" aria-hidden="true" style="animation-delay:${artDelay((layer as ArtLayer).mode, (layer as ArtLayer).timing, w)}ms">`, ...artCells, '</g>')
    parts.push('</g>')
  }

  if (showLegend) {
    const y = gridY + 7 * STEP - GAP + 10
    parts.push(...labels(sourceColors.size > 0 ? sourceLegend(options.sources ?? [], sourceColors, gridX, y, width - PAD) : levelLegend(theme, radius, width, y)))
  }

  parts.push(poweredBy(width, height, options.updated), '</svg>')
  return parts.join('\n')
}

/**
 * The art cell over grid cell (week, row): art is right-aligned, its week 52 on
 * the latest week. On a blank canvas a clear cell is level 0, the empty square.
 */
export function artCellAt(art: Art, weeks: number, week: number, row: number): number | null {
  const artWeek = week - (weeks - ART_WEEKS)
  const cell = artWeek < 0 || artWeek >= ART_WEEKS ? null : (art.cells[artWeek * ART_ROWS + row] ?? null)
  return cell ?? (art.blank ? 0 : null)
}

/** What a screen reader hears: whose art it is, and that the calendar is real. */
export function artLabel(mode: ArtMode, artBy: string, label: string): string {
  const by = `Art by @${artBy}`
  if (mode === 'reveal') return `${by}, then the real calendar: ${label}`
  if (mode === 'outro') return `${label}, then art by @${artBy}`
  return `${by}, alternating with the real calendar: ${label}`
}

/** The animation delay of one art column. */
export function artDelay(mode: ArtMode, timing: ArtTiming, week: number): number {
  const { calendarHoldMs, artHoldMs, staggerMs } = timing
  const ripple = week * staggerMs
  if (mode === 'reveal') return artHoldMs + ripple
  if (mode === 'outro') return calendarHoldMs + ripple
  return ripple
}

/**
 * The art layer's animation. Three things move: the art columns (.a, one
 * stagger step apart), the calendar's labels (.lb) and the credit (.by).
 * Labels are hidden and the credit shown from the first art column in to the
 * last one out. The resting state is the plain calendar, which is what reduced
 * motion shows; `both` fill holds the first keyframe during each delay.
 * The loop's cycle includes the sweep, so the calendar and the art are each
 * complete for their full hold at any stagger.
 * `under` (the SDK): the days below the art (.u) fade the other way, for a
 * transparent background where a rim can't cover them.
 */
export function artCss(mode: ArtMode, timing: ArtTiming, weeks: number, under = false): string {
  const { calendarHoldMs, artHoldMs, staggerMs } = timing
  const sweep = (weeks - 1) * staggerMs
  let keyframes: string
  let rules: string
  if (mode === 'loop') {
    // calendar hold | sweep in | art hold | sweep out
    const period = calendarHoldMs + (sweep + ART_FADE_MS) + artHoldMs + (sweep + ART_FADE_MS)
    const pct = (ms: number) => `${Math.round((ms / period) * 100000) / 1000}%`
    const pulse = (name: string, out: number, rest: 0 | 1) =>
      `@keyframes ${name}{0%,${pct(calendarHoldMs)}{opacity:${rest}}` +
      `${pct(calendarHoldMs + ART_FADE_MS)},${pct(out)}{opacity:${1 - rest}}` +
      `${out + ART_FADE_MS === period ? '' : `${pct(out + ART_FADE_MS)},`}100%{opacity:${rest}}}`
    // Column 0 leaves after the sweep and the hold; each column's delay shifts it by its step.
    const columnOut = calendarHoldMs + sweep + ART_FADE_MS + artHoldMs
    keyframes = pulse('ogca', columnOut, 0) + pulse('ogcb', period - ART_FADE_MS, 0) + pulse('ogcl', period - ART_FADE_MS, 1)
    const run = `${period}ms linear infinite both`
    rules = `.a{opacity:0;animation:ogca ${run}}.by{opacity:0;animation:ogcb ${run}}.lb{animation:ogcl ${run}}`
    if (under) {
      keyframes += pulse('ogcu', columnOut, 1)
      rules += `.u{animation:ogcu ${run}}`
    }
  } else {
    const reveal = mode === 'reveal'
    keyframes = '@keyframes ogci{from{opacity:0}to{opacity:1}}@keyframes ogco{from{opacity:1}to{opacity:0}}'
    const [art, labels] = reveal ? ['ogco', 'ogci'] : ['ogci', 'ogco']
    const run = `${ART_FADE_MS}ms ease-in-out`
    const swap = reveal ? artHoldMs + sweep : calendarHoldMs
    rules = `.a{opacity:0;animation:${art} ${run} both}.by{opacity:0;animation:${art} ${run} ${swap}ms both}.lb{animation:${labels} ${run} ${swap}ms both}`
    if (under) rules += `.u{animation:${labels} ${run} both}`
  }
  // pointer-events: a fully transparent cell still catches the mouse and would hide the day's tooltip.
  return `${keyframes}${rules}.a,.by{pointer-events:none}@media (prefers-reduced-motion:reduce){.a,.by,.lb${under ? ',.u' : ''}{animation:none}}`
}

/**
 * The day under an art cell has the same edges, so its colour would bleed
 * through the anti-aliasing. A half-pixel rim in the card's background covers
 * it. Outlined themes already draw a stroke there.
 */
function artEdgeCss(theme: Theme): string {
  if (theme.outline !== undefined) return ''
  const dark = theme.dark === undefined ? '' : `@media (prefers-color-scheme:dark){.a rect{stroke:${theme.dark.background}}}`
  return `.a rect{stroke:${theme.background};stroke-width:1;paint-order:stroke}${dark}`
}

function range(data: CalendarData, options: RenderOptions): [number, number] {
  if (options.year !== undefined) {
    const year = String(options.year).padStart(4, '0')
    return [toDayNumber(`${year}-01-01`), toDayNumber(`${year}-12-31`)]
  }
  let end = options.end
  if (end === undefined) {
    for (const d of data.days) if (end === undefined || d.date > end) end = d.date
  }
  if (end === undefined) throw new RangeError('renderCalendar needs `end` or `year` when there is no data')
  const to = toDayNumber(end)
  return [to - 364, to]
}

/**
 * A label above each week whose first shown day is in a new month. When the
 * first month has fewer than 2 weeks before the next label, it is dropped so
 * the labels never overlap.
 */
function monthLabels(gridStart: number, from: number, weeks: number): { week: number; name: string }[] {
  const labels: { week: number; name: string }[] = []
  let previous = -1
  for (let w = 0; w < weeks; w++) {
    const m = month(Math.max(gridStart + w * 7, from))
    if (m !== previous) labels.push({ week: w, name: MONTHS[m] as string })
    previous = m
  }
  const [first, second] = labels
  // A 3-letter label needs about 20px; two weeks give 26.
  if (first !== undefined && second !== undefined && second.week - first.week < 2) labels.shift()
  return labels
}

/** ` class="…"` for a cell: `o` when outlined, `cN` in auto mode for theme-coloured cells (not source colours). */
function cellClass(theme: Theme, level: number | undefined): string {
  const names = [...(theme.dark !== undefined && level !== undefined ? [`c${level}`] : []), ...(theme.outline === undefined ? [] : ['o'])]
  return names.length === 0 ? '' : ` class="${names.join(' ')}"`
}

/** The theme with levels 1-4 as shades of `color` (the dark-mode colours too). */
function tinted(theme: Theme, color: string): Theme {
  const empty = theme.levels[0]
  const levels = [empty, ...[1, 2, 3, 4].map((l) => shade(color, empty, l))] as unknown as Theme['levels']
  return { ...theme, levels, ...(theme.dark === undefined ? {} : { dark: tinted(theme.dark, color) }) }
}

function cellColor(theme: Theme, level: number, source: string | undefined, sourceColors: ReadonlyMap<string, string>): string {
  if (level > 0 && source !== undefined) {
    const color = sourceColors.get(source)
    if (color !== undefined) return shade(color, theme.levels[0], level)
    const palette = PROVIDER_LEVELS[source]
    if (palette !== undefined) return palette[level - 1] as string
  }
  return theme.levels[level] as string
}

function resolveSourceColors(sources: readonly LegendSource[]): Map<string, string> {
  const colors = new Map<string, string>()
  sources.forEach((s, i) => {
    const picked = s.color === undefined ? undefined : parseColor(s.color)
    colors.set(s.key, picked ?? (SOURCE_COLORS[i % SOURCE_COLORS.length] as string))
  })
  return colors
}

function levelLegend(theme: Theme, radius: number, width: number, y: number): string[] {
  const cellsX = width - PAD - 30 - 5 * STEP
  const parts = [`<text class="m" x="${cellsX - 6}" y="${y + CELL - 1}" text-anchor="end">Less</text>`]
  for (let l = 0; l < 5; l++) {
    parts.push(`<rect${cellClass(theme, l)} x="${cellsX + l * STEP}" y="${y}" width="${CELL}" height="${CELL}" rx="${radius}" fill="${theme.levels[l]}"/>`)
  }
  parts.push(`<text class="m" x="${cellsX + 5 * STEP + 3}" y="${y + CELL - 1}">More</text>`)
  return parts
}

/** ● label per source, left to right; entries that do not fit become "+N more". Shade = intensity. */
function sourceLegend(sources: readonly LegendSource[], colors: ReadonlyMap<string, string>, x0: number, y: number, maxX: number): string[] {
  const parts: string[] = []
  const note = 'darker = more'
  const noteX = maxX - note.length * 5.5
  let x = x0
  for (let i = 0; i < sources.length; i++) {
    const s = sources[i] as LegendSource
    const label = s.label.length > 24 ? `${s.label.slice(0, 23)}…` : s.label
    const w = 14 + label.length * 6 + 12
    if (x + w > noteX - 40 && i < sources.length - 1) {
      parts.push(`<text class="m" x="${x}" y="${y + CELL - 1}">+${sources.length - i} more</text>`)
      break
    }
    parts.push(`<circle cx="${x + 5}" cy="${y + 5}" r="5" fill="${colors.get(s.key)}"/>`)
    parts.push(`<text class="m" x="${x + 14}" y="${y + CELL - 1}">${escapeXml(label)}</text>`)
    x += w
  }
  parts.push(`<text class="m" x="${maxX}" y="${y + CELL - 1}" text-anchor="end">${note}</text>`)
  return parts
}

function defaultTitle(
  kind: CalendarData['kind'],
  days: readonly MergedDay[],
  levels: ReadonlyMap<IsoDate, number>,
  year: number | undefined,
): string {
  const period = year === undefined ? 'in the last year' : `in ${year}`
  if (kind === 'levels') {
    const active = [...levels.values()].filter((l) => l > 0).length
    return `Active ${formatNumber(active)} ${active === 1 ? 'day' : 'days'} ${period}`
  }
  const total = days.reduce((sum, d) => sum + d.value, 0)
  return `${formatNumber(total)} ${total === 1 ? 'contribution' : 'contributions'} ${period}`
}

function cellTitle(kind: CalendarData['kind'], date: IsoDate, value: number): string {
  if (kind === 'levels') return value > 0 ? `Active on ${date}` : `No activity on ${date}`
  if (value === 0) return `No contributions on ${date}`
  return `${formatNumber(value)} ${value === 1 ? 'contribution' : 'contributions'} on ${date}`
}

/** Locale-independent thousands separators, so output never depends on the host. */
function formatNumber(n: number): string {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}

function css(theme: Theme, animate: boolean): string {
  const base =
    `.bg{fill:${theme.background};stroke:${theme.border}}` +
    `text{font-family:${FONT};font-size:10px;fill:${theme.muted}}` +
    `.t{font-size:13px;font-weight:600;fill:${theme.text}}` +
    footerCss(theme) +
    modeCss(theme)
  if (!animate) return base
  return (
    base +
    `@keyframes f{from{opacity:0}to{opacity:1}}` +
    `.w{animation:f ${FADE_MS}ms ease-out both}` +
    `@media (prefers-reduced-motion:reduce){.w{animation:none}}`
  )
}

function clamp(n: number, min: number, max: number): number {
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : min
}
