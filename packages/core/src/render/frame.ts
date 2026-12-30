import type { Theme } from './themes.ts'

/** Shared look of every card: background, border, fonts. */
export const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif"

/** Height of the "Powered by Open Git Calendar" row under every card's content. */
export const FOOTER_HEIGHT = 14
/** Distance of the footer text from the right and bottom edges. */
const FOOTER_INSET = 8

/**
 * Cell classes and theme modes shared by every card's <style>:
 * `.o` outlined cells, `.c0`-`.c4` level cells that switch colour in auto
 * mode, and for auto (`theme.dark`) a prefers-color-scheme block that swaps
 * every themed colour. CSS beats the cells' fill attributes, so the light
 * colours stay as attributes and dark mode only overrides them.
 */
export function modeCss(theme: Theme): string {
  let css = theme.outline === undefined ? '' : `.o{stroke:${theme.outline};stroke-width:1}`
  const d = theme.dark
  if (d !== undefined) {
    css +=
      `@media (prefers-color-scheme:dark){.bg{fill:${d.background};stroke:${d.border}}text{fill:${d.muted}}` +
      `.t,.n,.s,.pbn{fill:${d.text}}${d.levels.map((c, i) => `.c${i}{fill:${c}}`).join('')}` +
      `${d.outline === undefined ? '' : `.o{stroke:${d.outline}}`}}`
  }
  return css
}

/** Styles for the footer; included by every card's <style>. */
export function footerCss(theme: Theme): string {
  return `.pb{font-size:9px;fill:${theme.muted}}.pbn{font-weight:700;fill:${theme.text}}`
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** "7 Dec 2026" from an ISO date; locale-independent. Undefined for anything else. */
export function formatDay(date: string): string | undefined {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date)
  const month = m === null ? undefined : MONTHS[Number(m[2]) - 1]
  return m === null || month === undefined ? undefined : `${Number(m[3])} ${month} ${m[1]}`
}

/** "Dec 2026" from an ISO date. Undefined for anything else. */
export function formatMonth(date: string): string | undefined {
  return formatDay(date)?.replace(/^\d+ /, '')
}

/**
 * The card's last row: "Powered by **Open Git Calendar**" on the right and,
 * when `updated` (an ISO date) is given, "Updated 7 Dec 2026" on the left.
 * A date, not "2 h ago": cards are cached images, a relative time would go stale.
 * `height` is the full card height.
 */
export function poweredBy(width: number, height: number, updated?: string): string {
  const y = height - FOOTER_INSET
  const day = updated === undefined ? undefined : formatDay(updated)
  const left = day === undefined ? '' : `<text class="pb" x="${FOOTER_INSET + 4}" y="${y}">Updated ${day}</text>\n`
  return `${left}<text class="pb" x="${width - FOOTER_INSET}" y="${y}" text-anchor="end">Powered by <tspan class="pbn">Open Git Calendar</tspan></text>`
}

/** `height` is the content's height; the footer row is added below it. */
export function frame(width: number, height: number, label: string, theme: Theme, body: string[], updated?: string): string {
  const total = height + FOOTER_HEIGHT
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${total}" viewBox="0 0 ${width} ${total}" role="img" aria-labelledby="ogc-title">`,
    `<title id="ogc-title">${label}</title>`,
    `<style>.bg{fill:${theme.background};stroke:${theme.border}}text{font-family:${FONT};font-size:11px;fill:${theme.muted}}` +
      `.t{font-size:13px;font-weight:600;fill:${theme.text}}.n{font-size:18px;font-weight:600;fill:${theme.text}}.s{fill:${theme.text}}${footerCss(theme)}${modeCss(theme)}</style>`,
    `<rect class="bg" x="0.5" y="0.5" width="${width - 1}" height="${total - 1}" rx="6"/>`,
    ...body,
    poweredBy(width, total, updated),
    '</svg>',
  ].join('\n')
}

/** Locale-independent thousands separators. */
export function formatNumber(n: number): string {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}
