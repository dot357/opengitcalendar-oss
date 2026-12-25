import { percentages } from '../stats.ts'
import { escapeXml } from './escape.ts'
import { formatNumber, frame } from './frame.ts'
import { parseColor, resolveTheme, SOURCE_COLORS, type Palette, type ThemeName, type ThemeOverrides } from './themes.ts'

export interface SplitItem {
  /** Stable source key: picks the palette colour by first appearance, like the calendar legend. */
  key: string
  label: string
  value: number
  color?: string
}

export interface SplitOptions {
  theme?: ThemeName
  colors?: ThemeOverrides
  /** Theme "custom": the owner's own palette; replaces the named theme's colours. */
  palette?: Palette
  /** Outline every cell (any theme; high-contrast themes always have it). */
  outline?: boolean
  title?: string
  hideTitle?: boolean
  /** Card width in px, 300-800. Default 400. */
  width?: number
  /** ISO date of the owner's latest sync or upload; shown as "Updated 7 Dec 2026" in the footer. */
  updated?: string
}

const PAD = 12
const MAX_ITEMS = 6

/** Source split bar (like a language bar): one segment per source, shares add up to 100%. Pure. */
export function renderSplitBar(items: readonly SplitItem[], options: SplitOptions = {}): string {
  const theme = resolveTheme(options.theme ?? 'light', options.colors ?? {}, options.palette, options.outline === true)
  const width = Math.min(800, Math.max(300, Math.round(options.width ?? 400)))
  const colored = items.map((item, i) => ({
    ...item,
    color: (item.color === undefined ? undefined : parseColor(item.color)) ?? (SOURCE_COLORS[i % SOURCE_COLORS.length] as string),
  }))
  const active = colored.filter((i) => i.value > 0).sort((a, b) => b.value - a.value)
  const shown = active.slice(0, MAX_ITEMS)
  const rest = active.slice(MAX_ITEMS)
  if (rest.length > 0) {
    shown.push({ key: 'other', label: 'Other', value: rest.reduce((s, i) => s + i.value, 0), color: theme.levels[1] })
  }
  const shares = percentages(shown.map((s) => s.value))
  const total = active.reduce((s, i) => s + i.value, 0)
  const title = options.title ?? `${formatNumber(total)} contributions by source`
  const showTitle = options.hideTitle !== true

  const parts: string[] = []
  let y = PAD
  if (showTitle) {
    parts.push(`<text class="t" x="${PAD}" y="${y + 13}">${escapeXml(title)}</text>`)
    y += 24
  }
  const barWidth = width - 2 * PAD
  parts.push(`<clipPath id="ogc-bar"><rect x="${PAD}" y="${y}" width="${barWidth}" height="8" rx="4"/></clipPath>`)
  parts.push(`<g clip-path="url(#ogc-bar)"><rect${theme.dark === undefined ? '' : ' class="c0"'} x="${PAD}" y="${y}" width="${barWidth}" height="8" fill="${theme.levels[0]}"/>`)
  let x = PAD
  shown.forEach((s, i) => {
    const w = i === shown.length - 1 ? PAD + barWidth - x : Math.round((barWidth * (shares[i] as number)) / 100)
    if (w > 0) parts.push(`<rect x="${x}" y="${y}" width="${w}" height="8" fill="${s.color}"/>`)
    x += w
  })
  parts.push('</g>')
  y += 22

  // Legend: two columns of "● label 62%".
  const colWidth = (width - 2 * PAD) / 2
  shown.forEach((s, i) => {
    const cx = PAD + (i % 2) * colWidth
    const cy = y + Math.floor(i / 2) * 20
    const label = s.label.length > 22 ? `${s.label.slice(0, 21)}…` : s.label
    parts.push(`<circle cx="${cx + 5}" cy="${cy + 4}" r="5" fill="${s.color}"/>`)
    parts.push(`<text class="s" x="${cx + 14}" y="${cy + 8}">${escapeXml(label)} <tspan>${shares[i]}%</tspan></text>`)
  })
  if (shown.length === 0) parts.push(`<text x="${PAD}" y="${y + 8}">No activity yet</text>`)
  const height = y + Math.max(1, Math.ceil(shown.length / 2)) * 20 + PAD - 4

  return frame(width, height, escapeXml(title), theme, parts, options.updated)
}
