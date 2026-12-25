import { artCss, artDelay, type ArtMode, type ArtTiming, resolveTheme, type Palette, type Theme, type ThemeName } from '@opengitcalendar/core'

/**
 * Every visual value is a CSS custom property with a Tailwind default (user
 * 2026-12-13), so a site restyles the embed from its own stylesheet:
 *
 *   ogc-calendar { --ogc-accent: #4f46e5; --ogc-font-family: Inter, sans-serif; }
 *
 * Custom properties pass into the shadow DOM; the stylesheet is adopted
 * (CSSStyleSheet), never inline, so a strict CSP needs no 'unsafe-inline'.
 */
export const BASE_CSS = `
:host {
  display: block;
  --ogc-font-family: ui-sans-serif, system-ui, sans-serif, 'Apple Color Emoji', 'Segoe UI Emoji', 'Segoe UI Symbol', 'Noto Color Emoji';
  --ogc-font-size: 0.875rem;
  --ogc-small-font-size: 0.75rem;
  --ogc-text: #0f172a;
  --ogc-muted: #64748b;
  --ogc-bg: transparent;
  --ogc-border: #e2e8f0;
  --ogc-border-width: 1px;
  --ogc-radius: 0.5rem;
  --ogc-padding: 1rem;
  --ogc-gap: 0.5rem;
  --ogc-accent: #f97316;
  --ogc-accent-text: #ffffff;
  --ogc-button-bg: transparent;
  --ogc-button-text: var(--ogc-muted);
  --ogc-button-radius: 0.375rem;
  --ogc-focus: var(--ogc-accent);
  --ogc-tooltip-bg: #0f172a;
  --ogc-tooltip-text: #f8fafc;
  --ogc-tooltip-radius: 0.375rem;
  --ogc-shadow: none;
  --ogc-width: fit-content;
  color: var(--ogc-text);
  font-family: var(--ogc-font-family);
  font-size: var(--ogc-font-size);
  line-height: 1.5;
}
:host([hidden]) { display: none; }
.frame {
  position: relative;
  box-sizing: border-box;
  width: var(--ogc-width);
  max-width: 100%;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--ogc-gap);
  padding: var(--ogc-padding);
  background: var(--ogc-bg);
  border: var(--ogc-border-width) solid var(--ogc-border);
  border-radius: var(--ogc-radius);
  box-shadow: var(--ogc-shadow);
  /* A picture, not a text: dragging over it must not highlight the labels. */
  -webkit-user-select: none;
  user-select: none;
}
.title { display: grid; font-weight: 600; }
.title > * { grid-area: 1 / 1; }
.years { display: flex; flex-wrap: wrap; gap: 0.25rem; }
/* Room beside the grid (.side, set by the element): the years stack there, and scroll when there are many. */
.side { grid-template-columns: minmax(0, 1fr) auto; column-gap: 1rem; }
.side .years { grid-column: 2; grid-row: 1 / span 2; flex-flow: column; height: 0; min-height: 100%; overflow-y: auto; scrollbar-width: thin; scrollbar-color: var(--ogc-border) transparent; }
.side .foot { grid-column: 1 / -1; }
.years button {
  font: inherit;
  font-size: var(--ogc-small-font-size);
  padding: 0.125rem 0.5rem;
  border: 0;
  border-radius: var(--ogc-button-radius);
  background: var(--ogc-button-bg);
  color: var(--ogc-button-text);
  cursor: pointer;
}
.years button[aria-pressed='true'] { background: var(--ogc-accent); color: var(--ogc-accent-text); }
button:focus-visible, svg:focus-visible { outline: 2px solid var(--ogc-focus); outline-offset: 2px; }
.scroll { overflow-x: auto; scrollbar-width: thin; scrollbar-color: var(--ogc-border) transparent; }
.scroll > svg { display: block; max-width: 100%; height: auto; }
svg { display: block; }
svg text { font-family: var(--ogc-font-family); font-size: 10px; fill: var(--ogc-muted); }
.cell.active { stroke: var(--ogc-focus); stroke-width: 1.5px; }
.tooltip {
  position: absolute;
  pointer-events: none;
  padding: 0.25rem 0.5rem;
  border-radius: var(--ogc-tooltip-radius);
  background: var(--ogc-tooltip-bg);
  color: var(--ogc-tooltip-text);
  font-size: var(--ogc-small-font-size);
  white-space: nowrap;
  transform: translate(-50%, calc(-100% - 6px));
}
.tooltip[hidden] { display: none; }
.foot { display: flex; justify-content: space-between; gap: var(--ogc-gap); font-size: var(--ogc-small-font-size); color: var(--ogc-muted); }
.foot a { color: inherit; }
/* Doodling (doodle attribute): a tool row, squares on top that never catch the pointer. */
.tools { display: flex; flex-wrap: wrap; align-items: center; gap: 0.25rem; font-size: var(--ogc-small-font-size); color: var(--ogc-muted); }
.tools button {
  font: inherit;
  padding: 0.125rem 0.5rem;
  border: var(--ogc-border-width) solid var(--ogc-border);
  border-radius: var(--ogc-button-radius);
  background: var(--ogc-button-bg);
  color: var(--ogc-button-text);
  cursor: pointer;
}
.tools button:not(.ink)[aria-pressed='true'] { background: var(--ogc-accent); border-color: var(--ogc-accent); color: var(--ogc-accent-text); }
.tools .ink { width: 1.25rem; height: 1.25rem; padding: 0; }
.tools .ink[aria-pressed='true'] { outline: 2px solid var(--ogc-focus); outline-offset: 1px; }
.ink[data-level='1'] { background: var(--ogc-level-1); } .ink[data-level='2'] { background: var(--ogc-level-2); }
.ink[data-level='3'] { background: var(--ogc-level-3); } .ink[data-level='4'] { background: var(--ogc-level-4); }
.tools[data-on='false'] .when-on { display: none; }
.doodle { pointer-events: none; }
.away { display: none; }
/* While a doodle is on screen the calendar steps back, or a drawing in its own colours would vanish into it. */
.doodled :is(.cell, .art) { opacity: 0.2; }
.drawing svg { cursor: crosshair; touch-action: none; }
.message { color: var(--ogc-muted); font-size: var(--ogc-small-font-size); }
.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
`

/**
 * The art's animation, the same as the art card's, with each column's delay as
 * a rule (no style attributes). While a visitor points at the calendar or has
 * it focused (.look), the real days show: a tooltip never describes a day that
 * is hidden, and anyone can stop the motion.
 */
export function artSheet(mode: ArtMode, timing: ArtTiming, weeks: number): string {
  const delays = Array.from({ length: weeks }, (_, w) => `.a[data-w='${w}'], .u[data-w='${w}'] { animation-delay: ${artDelay(mode, timing, w)}ms; }`)
  return `${artCss(mode, timing, weeks, true)}\n${delays.join('\n')}\n.look :is(.a, .u, .lb, .by) { animation: none; }`
}

/** Dark-mode chrome: Tailwind slate, used under theme="dark" and auto + prefers-color-scheme: dark. */
const DARK_CHROME = `--ogc-text: #f1f5f9; --ogc-muted: #94a3b8; --ogc-border: #334155; --ogc-tooltip-bg: #f8fafc; --ogc-tooltip-text: #0f172a;`

/** A dark background (relative luminance under 0.4) gets the dark chrome. */
function isDark(hex: string): boolean {
  const m = /^#([0-9a-f]{6})$/i.exec(hex)
  if (m === null) return false
  const [r, g, b] = [0, 2, 4].map((i) => parseInt((m[1] as string).slice(i, i + 2), 16) / 255) as [number, number, number]
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.4
}

const levelVars = (t: Theme) => t.levels.map((c, i) => `--ogc-level-${i}: ${c};`).join(' ')

/**
 * The cell colours for the chosen look, as defaults of --ogc-level-0..4 (a
 * site's own values win: they are set on the element, this sheet on :host).
 */
export function themeCss(look: { theme?: ThemeName; palette?: Palette }, scheme: 'auto' | 'light' | 'dark' | 'owner'): string {
  const cells = ".cell, .art[data-level='0'] { fill: var(--ogc-level-0); }" + [1, 2, 3, 4].map((l) => `[data-level='${l}'] { fill: var(--ogc-level-${l}); }`).join(' ')
  const light = resolveTheme('light')
  const dark = resolveTheme('dark')
  if (scheme === 'owner' && (look.palette !== undefined || (look.theme !== undefined && look.theme !== 'auto'))) {
    const own = resolveTheme(look.theme ?? 'light', {}, look.palette)
    return `:host { ${levelVars(own)} ${isDark(own.background) ? DARK_CHROME : ''} } ${cells}`
  }
  if (scheme === 'light') return `:host { ${levelVars(light)} } ${cells}`
  if (scheme === 'dark') return `:host { ${levelVars(dark)} ${DARK_CHROME} } ${cells}`
  return `:host { ${levelVars(light)} } @media (prefers-color-scheme: dark) { :host { ${levelVars(dark)} ${DARK_CHROME} } } ${cells}`
}
