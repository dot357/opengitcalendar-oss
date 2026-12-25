/**
 * Named themes plus validated colour overrides. The pattern (named themes,
 * per-colour overrides from query parameters) follows anuraghazra/github-readme-stats
 * (MIT); see the package README.
 */
export interface Theme {
  background: string
  border: string
  text: string
  muted: string
  /** Level 0 (no activity) to level 4. */
  levels: readonly [string, string, string, string, string]
  /** Cell outline colour; set, every cell gets a 1px outline (high contrast, or the outline option). */
  outline?: string
  /** Auto: the colours for viewers whose system is in dark mode (a CSS media query inside the SVG). */
  dark?: Theme
}

export type ThemeName =
  | 'light'
  | 'dark'
  | 'auto'
  | 'high-contrast'
  | 'grove'
  | 'grove-dark'
  | 'grove-high-contrast'
  | 'ember'
  | 'ember-dark'
  | 'ocean'
  | 'sunset'
  | 'mono'

const LIGHT: Theme = {
  background: '#ffffff',
  border: '#d0d7de',
  text: '#1f2328',
  muted: '#656d76',
  levels: ['#ebedf0', '#c7d2fe', '#818cf8', '#4f46e5', '#312e81'],
}
const DARK: Theme = {
  background: '#0d1117',
  border: '#30363d',
  text: '#e6edf3',
  muted: '#8d96a0',
  levels: ['#161b22', '#312e81', '#4338ca', '#6366f1', '#a5b4fc'],
}

/**
 * "grove" and "ember" use the familiar green and orange calendar colours;
 * neutral names, no third-party names or logos (renamed from "github" and
 * "gitlab" before launch: LEGACY_THEME_NAMES maps the old names).
 */
export const THEMES: Readonly<Record<ThemeName, Theme>> = {
  light: LIGHT,
  dark: DARK,
  auto: { ...LIGHT, dark: DARK },
  'high-contrast': {
    background: '#ffffff',
    border: '#1f2328',
    text: '#000000',
    muted: '#1f2328',
    levels: ['#ffffff', '#a5b4fc', '#6366f1', '#3730a3', '#1e1b4b'],
    outline: '#1f2328',
  },
  grove: {
    background: '#ffffff',
    border: '#d0d7de',
    text: '#1f2328',
    muted: '#656d76',
    levels: ['#ebedf0', '#9be9a8', '#40c463', '#30a14e', '#216e39'],
  },
  'grove-dark': {
    background: '#0d1117',
    border: '#30363d',
    text: '#e6edf3',
    muted: '#8d96a0',
    levels: ['#161b22', '#0e4429', '#006d32', '#26a641', '#39d353'],
  },
  'grove-high-contrast': {
    background: '#ffffff',
    border: '#1f2328',
    text: '#0e1116',
    muted: '#0e1116',
    levels: ['#ffffff', '#9be9a8', '#4ac26b', '#2da44e', '#116329'],
    outline: '#1f2328',
  },
  ember: {
    background: '#ffffff',
    border: '#dcdcde',
    text: '#333238',
    muted: '#737278',
    levels: ['#ececef', '#f8c56a', '#e8662c', '#b4421f', '#7b2a14'],
  },
  'ember-dark': {
    background: '#18171d',
    border: '#3a383f',
    text: '#ececef',
    muted: '#a4a3a8',
    levels: ['#2b2a33', '#7b2a14', '#b4421f', '#e8662c', '#f8c56a'],
  },
  ocean: {
    background: '#ffffff',
    border: '#d0d7de',
    text: '#0b2540',
    muted: '#5b7083',
    levels: ['#e8eef3', '#a5d8e6', '#4fb3d9', '#1f78b4', '#0b3d6b'],
  },
  sunset: {
    background: '#ffffff',
    border: '#e5d9d9',
    text: '#3b1f2b',
    muted: '#7a5c66',
    levels: ['#f3ecec', '#fbc4ab', '#f8961e', '#e4572e', '#8f2d56'],
  },
  mono: {
    background: '#ffffff',
    border: '#d0d7de',
    text: '#111111',
    muted: '#666666',
    levels: ['#ebedf0', '#c4c4c4', '#8a8a8a', '#4d4d4d', '#1a1a1a'],
  },
}

export type ThemeTier = 'free' | 'pro'

/**
 * Display name and tier of each theme, plus "custom" (the owner's own palette).
 * Free stays free: light/dark, auto (dark-mode readers) and high contrast
 * (accessibility). Pro themes are open to everyone until paid plans exist;
 * the API decides at render time (see the card controller).
 */
export const THEME_INFO: Readonly<Record<ThemeName | 'custom', { label: string; tier: ThemeTier }>> = {
  light: { label: 'Light', tier: 'free' },
  dark: { label: 'Dark', tier: 'free' },
  auto: { label: 'Auto (follows the viewer\'s dark mode)', tier: 'free' },
  'high-contrast': { label: 'High contrast', tier: 'free' },
  grove: { label: 'Grove', tier: 'pro' },
  'grove-dark': { label: 'Grove dark', tier: 'pro' },
  'grove-high-contrast': { label: 'Grove high contrast', tier: 'pro' },
  ember: { label: 'Ember', tier: 'pro' },
  'ember-dark': { label: 'Ember dark', tier: 'pro' },
  ocean: { label: 'Ocean', tier: 'pro' },
  sunset: { label: 'Sunset', tier: 'pro' },
  mono: { label: 'Mono', tier: 'pro' },
  custom: { label: 'Custom', tier: 'pro' },
}

/** An owner's own palette (theme "custom"): every colour a #rrggbb hex. */
export interface Palette {
  background: string
  border: string
  text: string
  muted: string
  levels: readonly [string, string, string, string, string]
}

/**
 * Default source colours: Okabe-Ito, a palette built to stay distinguishable
 * with colour-vision deficiencies. The same in every theme, so a source keeps
 * its colour; yellow comes last because it is faint on light backgrounds.
 */
export const SOURCE_COLORS: readonly string[] = ['#0072b2', '#e69f00', '#009e73', '#d55e00', '#56b4e9', '#cc79a7', '#f0e442']

/** Shade of `color` for levels 1-4: mixed toward the empty-cell colour, so it works on light and dark. */
export function shade(color: string, empty: string, level: number): string {
  const weight = [0, 0.35, 0.55, 0.78, 1][Math.min(4, Math.max(0, level))] as number
  const a = rgb(empty)
  const b = rgb(color)
  const mix = a.map((c, i) => Math.round(c + ((b[i] as number) - c) * weight))
  return `#${mix.map((c) => c.toString(16).padStart(2, '0')).join('')}`
}

function rgb(hex: string): [number, number, number] {
  let h = hex.replace('#', '')
  if (h.length === 3 || h.length === 4) h = [...h.slice(0, 3)].map((c) => c + c).join('')
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number]
}

/** Levels 1-4 per provider: legacy dominant colouring when no `sources` are given. Level 0 comes from the theme. */
export const PROVIDER_LEVELS: Readonly<Record<string, readonly [string, string, string, string]>> = {
  github: ['#9be9a8', '#40c463', '#30a14e', '#216e39'],
  gitlab: ['#fed7aa', '#fdba74', '#fc6d26', '#c2410c'],
  bitbucket: ['#bfdbfe', '#60a5fa', '#2684ff', '#0747a6'],
}

export interface ThemeOverrides {
  background?: string
  border?: string
  text?: string
  muted?: string
}

const HEX = /^#?([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i

/**
 * Accepts only hex colours (`#abc`, `abc`, `#aabbcc`, with optional alpha) and
 * returns them with a leading `#`. Anything else is rejected, so a query
 * parameter can never smuggle CSS or markup into the SVG.
 */
export function parseColor(value: string): string | undefined {
  const match = HEX.exec(value.trim())
  return match ? `#${(match[1] as string).toLowerCase()}` : undefined
}

export function isThemeName(name: string): name is ThemeName {
  return Object.hasOwn(THEMES, name)
}

/**
 * Named theme (or `palette`, the owner's own) with overrides applied; invalid
 * colours are ignored. `outline` adds cell outlines to any theme.
 */
export function resolveTheme(name: ThemeName = 'light', overrides: ThemeOverrides = {}, palette?: Palette, outline = false): Theme {
  const base: Theme = palette === undefined ? THEMES[name] : paletteTheme(palette)
  const theme: Theme = { ...base }
  for (const key of ['background', 'border', 'text', 'muted'] as const) {
    const raw = overrides[key]
    const color = raw === undefined ? undefined : parseColor(raw)
    if (color !== undefined) theme[key] = color
  }
  if (outline && theme.outline === undefined) theme.outline = theme.muted
  if (outline && theme.dark !== undefined && theme.dark.outline === undefined) theme.dark = { ...theme.dark, outline: theme.dark.muted }
  return theme
}

/** A palette as a theme; any colour that is not a valid hex falls back to Light's. */
function paletteTheme(p: Palette): Theme {
  const pick = (value: string, fallback: string) => parseColor(value) ?? fallback
  return {
    background: pick(p.background, LIGHT.background),
    border: pick(p.border, LIGHT.border),
    text: pick(p.text, LIGHT.text),
    muted: pick(p.muted, LIGHT.muted),
    levels: LIGHT.levels.map((fallback, i) => pick(p.levels[i] ?? '', fallback)) as unknown as Theme['levels'],
  }
}
