import { type Stats, streakProvenance, type VerifiedStreaks } from '../stats.ts'
import { escapeXml } from './escape.ts'
import { formatMonth, formatNumber, frame } from './frame.ts'
import { resolveTheme, type Palette, type ThemeName, type ThemeOverrides } from './themes.ts'

/**
 * verified: the provider confirmed the counts (OAuth source, P7). stale: an
 * OAuth source whose last good sync is over 7 days old (D14). self-reported:
 * uploaded by the CLI. flagged: implausible days. locked: was verified until
 * the owner stopped or unlinked it (OGC-31); its days stay as they were.
 */
export type Trust = 'verified' | 'stale' | 'locked' | 'self-reported' | 'flagged'

export interface StatsSource {
  label: string
  provider: string
  trust: Trust
  /** locked: ISO date of the last good sync, shown as "verified until Dec 2026". */
  until?: string
}

export interface StatsCardOptions {
  theme?: ThemeName
  colors?: ThemeOverrides
  /** Theme "custom": the owner's own palette; replaces the named theme's colours. */
  palette?: Palette
  /** Outline every cell (any theme; high-contrast themes always have it). */
  outline?: boolean
  title?: string
  hideTitle?: boolean
  /** Shown under the title, e.g. "in the last year". */
  period?: string
  /** ISO date of the owner's latest sync or upload; shown as "Updated 7 Dec 2026" in the footer. */
  updated?: string
  /**
   * The streaks over verified sources only (OGC-17 D5). Given, each streak
   * tile says how much of it is verified: "✓ verified", "12 d verified"
   * or "self-reported".
   */
  verified?: VerifiedStreaks
}

const WIDTH = 400
const PAD = 12
const PROVIDERS: Record<string, string> = { github: 'GitHub', gitlab: 'GitLab', bitbucket: 'Bitbucket', git: 'Git' }
const TRUST: Record<Trust, { text: string; color: string }> = {
  verified: { text: '✓ verified', color: '#1a7f37' },
  stale: { text: 'stale', color: '#8c959f' },
  locked: { text: 'locked', color: '#656d76' },
  'self-reported': { text: 'self-reported', color: '#656d76' },
  flagged: { text: '! flagged', color: '#bc4c00' },
}

/**
 * One line per source: "Work · GitHub", or just "GitHub" when the label is
 * the provider's name (a synced source's default), so it never reads
 * "GitHub · GitHub". Lines that would still read the same get " 2", " 3".
 * Returns escaped SVG text.
 */
function sourceNames(sources: readonly StatsSource[]): { source: StatsSource; name: string }[] {
  const seen = new Map<string, number>()
  return sources.map((source) => {
    const provider = PROVIDERS[source.provider] ?? source.provider
    const raw = source.label.trim()
    const label = raw.length > 28 ? `${raw.slice(0, 27)}…` : raw
    const plain = label.toLowerCase() === provider.toLowerCase() || label === ''
    const key = plain ? provider : `${label} · ${provider}`
    const n = (seen.get(key) ?? 0) + 1
    seen.set(key, n)
    const suffix = n > 1 ? ` ${n}` : ''
    const name = plain
      ? `${escapeXml(provider)}${suffix}`
      : `${escapeXml(label)}${suffix} <tspan>· ${escapeXml(provider)}</tspan>`
    return { source, name }
  })
}

/** The line under a streak tile: how much of the streak verified days carry. */
function streakMark(full: number, verified: number): { text: string; color: string } | undefined {
  const p = streakProvenance(full, verified)
  switch (p.kind) {
    case 'none':
      return undefined
    case 'verified':
      return TRUST.verified
    case 'self-reported':
      return TRUST['self-reported']
    case 'partial':
      return { text: `${formatNumber(p.verified)} d verified`, color: TRUST['self-reported'].color }
  }
}

/** Streak and totals card with one trust badge per source. Pure. */
export function renderStatsCard(stats: Stats, sources: readonly StatsSource[], options: StatsCardOptions = {}): string {
  const theme = resolveTheme(options.theme ?? 'light', options.colors ?? {}, options.palette, options.outline === true)
  const title = options.title ?? 'Contribution stats'
  const parts: string[] = []
  let y = PAD
  if (options.hideTitle !== true) {
    parts.push(`<text class="t" x="${PAD}" y="${y + 13}">${escapeXml(title)}</text>`)
    if (options.period !== undefined) parts.push(`<text x="${WIDTH - PAD}" y="${y + 13}" text-anchor="end">${escapeXml(options.period)}</text>`)
    y += 26
  }

  const tiles: [string, string][] = [
    [formatNumber(stats.total), 'contributions'],
    [`${formatNumber(stats.currentStreak)} d`, 'current streak'],
    [`${formatNumber(stats.longestStreak)} d`, 'longest streak'],
    [formatNumber(stats.activeDays), 'active days'],
  ]
  const tileWidth = (WIDTH - 2 * PAD) / tiles.length
  const marks = options.verified === undefined
    ? []
    : [
        undefined,
        streakMark(stats.currentStreak, options.verified.currentStreak),
        streakMark(stats.longestStreak, options.verified.longestStreak),
        undefined,
      ]
  tiles.forEach(([n, label], i) => {
    const x = PAD + i * tileWidth
    parts.push(`<text class="n" x="${x}" y="${y + 18}">${n}</text>`, `<text x="${x}" y="${y + 34}">${label}</text>`)
    const mark = marks[i]
    if (mark !== undefined) parts.push(`<text x="${x}" y="${y + 48}" style="fill:${mark.color}">${mark.text}</text>`)
  })
  y += marks.some((m) => m !== undefined) ? 58 : 44
  if (stats.bestDay !== undefined) {
    parts.push(`<text x="${PAD}" y="${y + 10}">Best day: ${formatNumber(stats.bestDay.value)} on ${stats.bestDay.date}</text>`)
    y += 18
  }

  for (const { source: s, name } of sourceNames(sources.slice(0, 6))) {
    const trust = TRUST[s.trust]
    const month = s.trust === 'locked' && s.until !== undefined ? formatMonth(s.until) : undefined
    parts.push(
      `<text class="s" x="${PAD}" y="${y + 14}">${name}</text>`,
      `<text x="${WIDTH - PAD}" y="${y + 14}" text-anchor="end" style="fill:${trust.color}">${month === undefined ? trust.text : `verified until ${month}`}</text>`,
    )
    y += 20
  }
  if (sources.length > 6) {
    parts.push(`<text x="${PAD}" y="${y + 14}">+${sources.length - 6} more sources</text>`)
    y += 20
  }
  return frame(WIDTH, y + PAD, escapeXml(title), theme, parts, options.updated)
}
