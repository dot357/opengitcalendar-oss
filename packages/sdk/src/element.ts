import { artLabel, type ArtMode, calendarGrid, type CalendarGrid, type GridCell, streakProvenance } from '@opengitcalendar/core'
import { browserFetch, EmbedError, type FetchLike, loadProfile, type ProfileData } from './data.ts'
import { cellAtPoint, drawArt, drawGrid, doodleRect, type DrawOptions, step } from './draw.ts'
import { artSheet, BASE_CSS, themeCss } from './styles.ts'

export const DEFAULT_API = 'https://opengitcalendar.com'
/** The width the stacked years and the frame's padding take, in px. */
const YEARS_ROOM = 140
type Scheme = 'auto' | 'light' | 'dark' | 'owner'

const int = (value: string | null, fallback: number, min: number, max: number) => {
  const n = value === null ? Number.NaN : Number.parseInt(value, 10)
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback
}

function sheet(css: string): CSSStyleSheet {
  const s = new CSSStyleSheet()
  s.replaceSync(css)
  return s
}

/**
 * <ogc-calendar handle="emre" key="ogc_pk_…" theme="auto|light|dark|owner"
 *   art="loop|reveal|outro|only|off" doodle[="local"] year="2026" week-start="monday" cell-size="10" gap="3" radius="2" api="…">
 *
 * Restyle with CSS custom properties (--ogc-*, Tailwind defaults) or ::part()
 * (frame, head, label, credit, years, year, grid, cell, art, tooltip, foot, message,
 * tools, doodle). `doodle` lets visitors draw on the calendar: only on their
 * screen, never sent or stored, gone on reload.
 * No cookies, no storage, no inline styles or scripts, no third-party requests.
 */
export class OgcCalendar extends HTMLElement {
  static observedAttributes = ['handle', 'key', 'theme', 'year', 'art', 'api', 'week-start', 'cell-size', 'gap', 'radius', 'doodle']
  /** Replaced in tests. */
  static fetchImpl: FetchLike = browserFetch

  private readonly root: ShadowRoot
  private readonly base = sheet(BASE_CSS)
  private request = 0
  private grid: CalendarGrid | undefined
  private cells = new Map<string, SVGRectElement>()
  private active: GridCell | undefined
  private tooltip: HTMLElement | undefined
  private live: HTMLElement | undefined
  private scheduled = false
  private resize: ResizeObserver | undefined
  /** Doodling: on or off, the colour in hand (1-4, 0 erases), the squares by "week,row". */
  private drawing = false
  private ink = 4
  private doodles = new Map<string, SVGRectElement>()
  private layer: SVGGElement | undefined
  private size: DrawOptions = { cellSize: 10, gap: 3, radius: 2 }

  constructor() {
    super()
    this.root = this.attachShadow({ mode: 'open' })
    this.root.adoptedStyleSheets = [this.base]
  }

  connectedCallback(): void {
    this.schedule()
  }

  disconnectedCallback(): void {
    this.resize?.disconnect()
  }

  attributeChangedCallback(): void {
    if (this.isConnected) this.schedule()
  }

  /** Several attributes set in a row load once. */
  private schedule(): void {
    if (this.scheduled) return
    this.scheduled = true
    queueMicrotask(() => {
      this.scheduled = false
      void this.load()
    })
  }

  private async load(): Promise<void> {
    const handle = this.getAttribute('handle')
    const key = this.getAttribute('key')
    if (handle === null || key === null) return this.message('Add handle="…" and key="…" to <ogc-calendar>.')
    const yearAttr = this.getAttribute('year')
    const year = yearAttr !== null && /^\d{4}$/.test(yearAttr) ? Number(yearAttr) : undefined
    const id = ++this.request
    try {
      const data = await loadProfile(this.api, handle, key, year, OgcCalendar.fetchImpl)
      if (id === this.request) this.render(handle, data)
    } catch (error) {
      if (id === this.request) this.message(error instanceof EmbedError ? error.message : 'Could not load the calendar.')
    }
  }

  private get api(): string {
    return this.getAttribute('api') ?? DEFAULT_API
  }

  private message(text: string): void {
    const p = document.createElement('p')
    p.className = 'message'
    p.setAttribute('part', 'message')
    p.textContent = text
    this.root.replaceChildren(p)
  }

  private render(handle: string, data: ProfileData): void {
    const scheme = (['auto', 'light', 'dark', 'owner'] as const).find((s) => s === this.getAttribute('theme')) ?? 'auto'
    const weekStart = this.getAttribute('week-start') === 'monday' ? 1 : 0
    const grid = calendarGrid(
      { days: data.days as never, kind: data.kind },
      data.year === undefined ? { end: data.today as never, weekStart } : { year: data.year, weekStart },
    )
    this.grid = grid
    this.active = undefined
    this.drawing = false
    this.doodles = new Map()
    const size = {
      cellSize: int(this.getAttribute('cell-size'), 10, 6, 24),
      gap: int(this.getAttribute('gap'), 3, 0, 8),
      radius: int(this.getAttribute('radius'), 2, 0, 12),
    }
    this.size = size
    const asked = (['loop', 'reveal', 'outro', 'only', 'off'] as const).find((m) => m === this.getAttribute('art'))
    const art = asked === 'off' || !drawable(data.art) ? undefined : data.art
    if (art !== undefined && asked === 'only') return this.renderArtOnly(handle, data, art, scheme, size)
    // The art plays over the last 12 months; a year someone picked is there to be read.
    const play: ArtMode | undefined = art === undefined || data.year !== undefined || asked === 'only' || asked === 'off' ? undefined : (asked ?? art.play.mode)
    const drawn = drawGrid(document, grid, size, play === undefined ? undefined : art)
    this.cells = drawn.cells
    if (art !== undefined && play !== undefined) drawn.svg.setAttribute('aria-label', `${artLabel(play, art.by, grid.label)}. Use the arrow keys to read each day.`)

    const frame = el('div', 'frame')
    const head = el('div', 'head')
    const title = el('div', 'title')
    const label = el('span', 'label', grid.label)
    label.classList.add('lb')
    title.append(label)
    if (art !== undefined && play !== undefined) {
      const credit = el('span', 'credit', `Art by @${art.by}`)
      credit.classList.add('by')
      credit.setAttribute('aria-hidden', 'true')
      title.append(credit)
    }
    head.append(title)
    let years: HTMLElement | undefined
    if (data.years.length > 1) {
      years = el('div', 'years')
      years.setAttribute('role', 'group')
      years.setAttribute('aria-label', 'Year')
      const choices: (number | undefined)[] = [undefined, ...data.years]
      for (const y of choices) {
        const b = el('button', 'year', y === undefined ? 'Last year' : String(y))
        b.type = 'button'
        b.setAttribute('aria-pressed', String(y === data.year))
        b.addEventListener('click', () => (y === undefined ? this.removeAttribute('year') : this.setAttribute('year', String(y))))
        years.append(b)
      }
    }
    const scroll = this.box(data, scheme, drawn.svg, art === undefined || play === undefined ? '' : artSheet(play, art.play.timing, grid.weeks))
    this.tooltip = el('div', 'tooltip')
    this.tooltip.setAttribute('role', 'tooltip')
    this.tooltip.hidden = true
    this.live = el('div', 'sr')
    this.live.setAttribute('aria-live', 'polite')
    const foot = el('div', 'foot')
    const streak = el('span', 'streak', streakLine(data))
    streak.classList.add('lb')
    foot.append(streak, this.brand(handle))
    const guestbook = data.guestbook
    const tools = this.hasAttribute('doodle') || (guestbook?.items.length ?? 0) > 0 ? this.tools(frame, drawn.svg, handle, guestbook) : undefined
    frame.append(head, ...(years === undefined ? [] : [years]), scroll, ...(tools === undefined ? [] : [tools]), foot, this.tooltip, this.live)
    this.root.replaceChildren(frame)
    this.fitYears(frame, years === undefined ? undefined : Number(drawn.svg.getAttribute('width')) + YEARS_ROOM)
    scroll.scrollLeft = scroll.scrollWidth

    if (play !== undefined) {
      const look = () => frame.classList.add('look')
      // A reveal has shown its art by then: it doesn't start over.
      const away = () => {
        if (play !== 'reveal' && !frame.matches(':hover') && this.root.activeElement === null) frame.classList.remove('look')
      }
      frame.addEventListener('pointerenter', look)
      frame.addEventListener('focusin', look)
      frame.addEventListener('pointerleave', away)
      frame.addEventListener('focusout', away)
    }
    drawn.svg.addEventListener('pointerover', (e) => {
      if (!this.drawing) this.show(this.cellAt(e.target))
    })
    drawn.svg.addEventListener('pointerleave', () => this.show(undefined))
    drawn.svg.addEventListener('focus', () => this.show(this.active ?? grid.cells.at(-1)))
    drawn.svg.addEventListener('blur', () => this.show(undefined))
    drawn.svg.addEventListener('keydown', (e) => {
      const from = this.active ?? grid.cells.at(-1)
      if (this.drawing && from !== undefined && (e.key === ' ' || e.key === 'Enter')) {
        e.preventDefault()
        this.paint(from.week, from.row)
        if (this.live !== undefined) this.live.textContent = this.ink === 0 ? 'Erased' : 'Painted'
        return
      }
      const next = from === undefined ? undefined : step(grid, from, e.key)
      if (next === undefined) return
      e.preventDefault()
      this.show(next, true)
    })
  }

  /**
   * The doodle tools: Draw turns it on; then the theme's four colours, Erase
   * and Clear. Drag (mouse or touch) or Space/Enter on the focused day paints.
   * With the owner's guestbook on: "Leave it for @owner" opens the page that
   * sends it (after signing in), and Guestbook pages through approved ones.
   */
  private tools(frame: HTMLElement, svg: SVGSVGElement, handle: string, guestbook: ProfileData['guestbook']): HTMLElement {
    const tools = el('div', 'tools')
    tools.setAttribute('role', 'group')
    tools.setAttribute('aria-label', 'Draw on this calendar')
    tools.dataset.on = 'false'
    this.layer = document.createElementNS('http://www.w3.org/2000/svg', 'g')
    svg.append(this.layer)
    const button = (text: string, label?: string) => {
      const b = el('button', 'tool', text)
      b.type = 'button'
      if (label !== undefined) b.setAttribute('aria-label', label)
      return b
    }
    const toggle = button('Draw')
    toggle.setAttribute('aria-pressed', 'false')
    const inks = [1, 2, 3, 4, 0].map((level) => {
      const b = level === 0 ? button('Erase') : button('', `Colour ${level} of 4`)
      if (level !== 0) b.classList.add('ink')
      b.classList.add('when-on')
      b.dataset.level = String(level)
      b.setAttribute('aria-pressed', String(level === this.ink))
      b.addEventListener('click', () => {
        this.ink = level
        for (const other of inks) other.setAttribute('aria-pressed', String(other === b))
      })
      return b
    })
    const clear = button('Clear')
    clear.classList.add('when-on')
    clear.addEventListener('click', () => {
      for (const r of this.doodles.values()) r.remove()
      this.doodles.clear()
      frame.classList.remove('doodled')
    })
    const note = el('span', 'note', 'Only on your screen')
    note.classList.add('when-on')
    toggle.addEventListener('click', () => {
      this.drawing = !this.drawing
      toggle.textContent = this.drawing ? 'Done' : 'Draw'
      toggle.setAttribute('aria-pressed', String(this.drawing))
      tools.dataset.on = String(this.drawing)
      frame.classList.toggle('drawing', this.drawing)
      this.show(undefined)
      if (this.live !== undefined) this.live.textContent = this.drawing ? 'Drawing. Drag over the calendar, or move with the arrow keys and press Space.' : ''
    })
    // Drag: the pointer stays with the grid (captured), so a fast stroke or a finger leaving a cell keeps painting.
    let down = false
    const at = (e: PointerEvent) => {
      const box = svg.getBoundingClientRect()
      const width = Number(svg.getAttribute('width'))
      const height = Number(svg.getAttribute('height'))
      if (box.width === 0 || box.height === 0) return
      const cell = cellAtPoint(((e.clientX - box.left) * width) / box.width, ((e.clientY - box.top) * height) / box.height, this.size, this.grid?.weeks ?? 0)
      if (cell !== undefined) this.paint(cell.week, cell.row)
    }
    svg.addEventListener('pointerdown', (e) => {
      if (!this.drawing || e.button !== 0) return
      e.preventDefault()
      down = true
      try {
        svg.setPointerCapture(e.pointerId)
      } catch {
        // The pointer is already gone (or no capture outside browsers): this stroke just ends sooner.
      }
      at(e)
    })
    svg.addEventListener('pointermove', (e) => {
      if (this.drawing && down) at(e)
    })
    const up = () => (down = false)
    svg.addEventListener('pointerup', up)
    svg.addEventListener('pointercancel', up)
    const doodle = this.hasAttribute('doodle')
    const leave = button(`Leave it for @${handle}`)
    leave.classList.add('when-on')
    leave.addEventListener('click', () => {
      if (this.doodles.size === 0) {
        if (this.live !== undefined) this.live.textContent = 'Draw something first.'
        return
      }
      // A new tab on Open Git Calendar: the drawing rides in the fragment, which is never sent to any server from here.
      window.open(new URL(`/leave/${encodeURIComponent(handle)}#d=${this.doodleCells()}`, this.api).toString(), '_blank', 'noopener')
    })
    const offerLeave = doodle && guestbook !== undefined && this.getAttribute('doodle') !== 'local'
    tools.append(...(doodle ? [toggle, ...inks, clear, ...(offerLeave ? [leave] : []), note] : []), ...this.guestbookTools(frame, guestbook, toggle))
    return tools
  }

  /** Guestbook: pages through approved drawings over the faded calendar; Draw (or Close) leaves it. */
  private guestbookTools(frame: HTMLElement, guestbook: ProfileData['guestbook'], draw: HTMLButtonElement): HTMLElement[] {
    const items = guestbook?.items.filter((g) => /^[0-4]{371}$/.test(g.cells)) ?? []
    if (items.length === 0 || this.layer === undefined) return []
    const shown = document.createElementNS('http://www.w3.org/2000/svg', 'g')
    this.layer.after(shown)
    const open = el('button', 'tool', `Guestbook (${items.length}${guestbook?.more === true ? '+' : ''})`)
    open.type = 'button'
    open.setAttribute('aria-pressed', 'false')
    const prev = el('button', 'tool', '◀')
    const next = el('button', 'tool', '▶')
    prev.setAttribute('aria-label', 'Newer drawing')
    next.setAttribute('aria-label', 'Older drawing')
    const by = el('span', 'note')
    by.setAttribute('aria-live', 'polite')
    const parts = [prev, next, by]
    let at = -1
    const show = (i: number) => {
      at = i
      shown.replaceChildren()
      const on = i >= 0
      open.setAttribute('aria-pressed', String(on))
      for (const p of parts) p.hidden = !on
      frame.classList.toggle('doodled', on || this.doodles.size > 0)
      this.layer?.classList.toggle('away', on)
      if (!on) return
      const item = items[i] as (typeof items)[number]
      const offset = (this.grid?.weeks ?? 53) - 53
      for (let c = 0; c < 371; c++) {
        const level = Number(item.cells[c])
        const week = Math.floor(c / 7) + offset
        if (level > 0 && week >= 0) shown.append(doodleRect(document, week, c % 7, level, this.size))
      }
      by.textContent = `${i + 1} of ${items.length} · by ${item.by === null ? 'a visitor' : `@${item.by}`}`
      prev.disabled = i === 0
      next.disabled = i === items.length - 1
    }
    open.addEventListener('click', () => {
      if (at >= 0) return show(-1)
      if (this.drawing) draw.click()
      show(0)
    })
    prev.addEventListener('click', () => show(Math.max(0, at - 1)))
    next.addEventListener('click', () => show(Math.min(items.length - 1, at + 1)))
    draw.addEventListener('click', () => {
      if (at >= 0) show(-1)
    })
    for (const p of parts) p.hidden = true
    return [open, ...parts]
  }

  /** The doodle as the guestbook sends it: 53 x 7 digits, week by week, the latest 53 weeks of the grid. */
  /**
   * The doodle on screen as 371 digits (week * 7 + row, 0 = empty, 1-4 = the
   * four shades), or null when nothing is painted. Lets a host page hand the
   * drawing on, e.g. the landing's "Keep it as your art".
   */
  doodle(): string | null {
    const cells = this.doodleCells()
    return /[1-4]/.test(cells) ? cells : null
  }

  private doodleCells(): string {
    const cells = Array<string>(371).fill('0')
    const offset = (this.grid?.weeks ?? 53) - 53
    for (const [id, r] of this.doodles) {
      const [week, row] = id.split(',').map(Number) as [number, number]
      const w = week - offset
      if (w >= 0 && w < 53) cells[w * 7 + row] = r.getAttribute('data-level') ?? '0'
    }
    return cells.join('')
  }

  /** One square of the doodle, on a real day only; the colour in hand, or erased. */
  private paint(week: number, row: number): void {
    if (this.layer === undefined || this.grid?.cells.some((c) => c.week === week && c.row === row) !== true) return
    const id = `${week},${row}`
    this.doodles.get(id)?.remove()
    this.doodles.delete(id)
    if (this.ink !== 0) {
      const r = doodleRect(document, week, row, this.ink, this.size)
      this.layer.append(r)
      this.doodles.set(id, r)
    }
    this.layer.closest('.frame')?.classList.toggle('doodled', this.doodles.size > 0)
  }

  /** Years beside the grid when the element is wide enough for both at full size, else in a row above it. */
  private fitYears(frame: HTMLElement, needed: number | undefined): void {
    this.resize?.disconnect()
    if (needed === undefined) return
    const fit = () => frame.classList.toggle('side', this.clientWidth >= needed)
    fit()
    // Missing only outside browsers.
    if (typeof ResizeObserver === 'undefined') return
    this.resize = new ResizeObserver(fit)
    this.resize.observe(this)
  }

  /** art="only": the drawing and whose it is; no calendar, no numbers, no motion. */
  private renderArtOnly(handle: string, data: ProfileData, art: NonNullable<ProfileData['art']>, scheme: Scheme, size: Parameters<typeof drawArt>[3]): void {
    this.grid = undefined
    this.cells = new Map()
    this.tooltip = undefined
    this.resize?.disconnect()
    const frame = el('div', 'frame')
    const foot = el('div', 'foot')
    foot.append(el('span', 'credit', `Art by @${art.by}`), this.brand(handle))
    frame.append(this.box(data, scheme, drawArt(document, art, `${art.title}. Art by @${art.by}`, size)), foot)
    this.root.replaceChildren(frame)
  }

  /**
   * The grid's box, and the sheet that goes with it. The grid scales down to
   * fit, to 60% at most; narrower than that it scrolls, starting at the latest
   * week. In the adopted sheet: no style attributes.
   */
  private box(data: ProfileData, scheme: Scheme, svg: SVGSVGElement, extra = ''): HTMLElement {
    const minWidth = Math.round(Number(svg.getAttribute('width')) * 0.6)
    this.root.adoptedStyleSheets = [this.base, sheet(`${themeCss(data.look, scheme)}\n.scroll > svg { min-width: ${minWidth}px; }\n${extra}`)]
    const scroll = el('div', 'scroll')
    scroll.append(svg)
    return scroll
  }

  private brand(handle: string): HTMLElement {
    const link = document.createElement('a')
    link.href = new URL(`/u/${encodeURIComponent(handle)}`, this.api).toString()
    link.target = '_blank'
    link.rel = 'noopener'
    link.textContent = 'Open Git Calendar'
    link.setAttribute('part', 'brand')
    return link
  }

  private cellAt(target: EventTarget | null): GridCell | undefined {
    const date = target instanceof Element ? target.getAttribute('data-date') : null
    return date === null ? undefined : this.grid?.cells.find((c) => c.date === date)
  }

  /** Tooltip over a cell (pointer or keyboard); `announce` reads it to screen readers. */
  private show(cell: GridCell | undefined, announce = false): void {
    if (this.active !== undefined) this.cells.get(this.active.date)?.classList.remove('active')
    this.active = cell
    const tip = this.tooltip
    if (tip === undefined) return
    if (cell === undefined) {
      tip.hidden = true
      return
    }
    const rect = this.cells.get(cell.date)
    rect?.classList.add('active')
    tip.textContent = cell.title
    tip.hidden = false
    const frame = tip.parentElement?.getBoundingClientRect()
    const box = rect?.getBoundingClientRect()
    if (frame !== undefined && box !== undefined) {
      // CSSOM, not a style attribute: allowed under a strict CSP.
      tip.style.left = `${box.left - frame.left + box.width / 2}px`
      tip.style.top = `${box.top - frame.top}px`
    }
    if (announce && this.live !== undefined) this.live.textContent = cell.title
  }
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, part: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  e.className = part
  e.setAttribute('part', part)
  if (text !== undefined) e.textContent = text
  return e
}

/** Art this version can draw; anything else (a newer format) leaves the plain calendar. */
function drawable(art: ProfileData['art']): art is NonNullable<ProfileData['art']> {
  return art != null && art.v === 1 && Array.isArray(art.cells) && art.cells.length === 53 * 7 && Array.isArray(art.palette) && art.play?.timing !== undefined
}

/** "Current streak 12 days · ✓ verified" (the profile's rules, OGC-17 D5). */
export function streakLine(data: ProfileData): string {
  const s = data.summary
  if (s.currentStreak <= 0) return `Longest streak ${days(s.longestStreak)}`
  const p = streakProvenance(s.currentStreak, s.verified.currentStreak)
  const note = p.kind === 'verified' ? '✓ verified' : p.kind === 'partial' ? `${days(p.verified)} verified` : 'self-reported'
  return `Current streak ${days(s.currentStreak)} · ${note}`
}

const days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`

/** Registers <ogc-calendar> once (safe to call twice, e.g. two copies of the script). */
export function define(registry: CustomElementRegistry = customElements): void {
  if (registry.get('ogc-calendar') === undefined) registry.define('ogc-calendar', OgcCalendar)
}
