import { before, test } from 'node:test'
import assert from 'node:assert/strict'
import { Window } from 'happy-dom'

// A browser stand-in: the element needs HTMLElement, customElements, document, CSSStyleSheet.
const window = new Window({ url: 'https://a-site.dev/' })
for (const name of ['HTMLElement', 'Element', 'customElements', 'document', 'CSSStyleSheet', 'Event', 'KeyboardEvent'] as const) {
  Object.defineProperty(globalThis, name, { value: (window as unknown as Record<string, unknown>)[name], configurable: true })
}
type Sdk = typeof import('../src/index.ts')
let sdk: Sdk
const calls: { url: string; init: RequestInit }[] = []
let reply: () => Response = () => new Response('{}', { status: 500 })

const DATA = {
  today: '2026-11-20',
  years: [2026, 2025],
  kind: 'counts',
  days: [{ date: '2026-11-18', value: 1 }, { date: '2026-11-19', value: 9 }],
  sources: [{ n: 1, provider: 'github', label: 'GitHub', trust: 'verified' }],
  summary: { total: 10, currentStreak: 3, longestStreak: 3, verified: { currentStreak: 2, longestStreak: 2 } },
  look: { theme: 'dark', outline: false },
}
const ok = (body: unknown = DATA) => () => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })

before(async () => {
  sdk = await import('../src/index.ts')
  sdk.OgcCalendar.fetchImpl = async (url, init) => {
    calls.push({ url, init })
    return reply()
  }
  sdk.define()
  sdk.define() // a second copy of the script must not throw
})

async function mount(attrs: Record<string, string>) {
  const el = document.createElement('ogc-calendar')
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  document.body.append(el)
  await new Promise((r) => setTimeout(r, 20))
  return el.shadowRoot as ShadowRoot
}

test('loads once with the key, without cookies, and draws every day of the year', async () => {
  calls.length = 0
  reply = ok()
  const root = await mount({ handle: 'emre', key: 'ogc_pk_aaaaaaaaaaaaaaaaaaaaaaaa', api: 'https://api.example' })
  assert.equal(calls.length, 1, 'attributes set together load once')
  assert.equal(calls[0]?.url, 'https://api.example/v1/sdk/emre?key=ogc_pk_aaaaaaaaaaaaaaaaaaaaaaaa')
  assert.equal(calls[0]?.init.credentials, 'omit')
  assert.equal(root.querySelectorAll('rect.cell').length, 365)
  assert.equal(root.querySelector('rect[data-date="2026-11-19"]')?.getAttribute('data-level'), '4')
  assert.equal(root.querySelector('.label')?.textContent, '10 contributions in the last year')
  assert.match(root.querySelector('.streak')?.textContent ?? '', /Current streak 3 days · 2 days verified/)
  assert.equal(root.querySelector('a[part="brand"]')?.getAttribute('href'), 'https://api.example/u/emre')
  assert.equal(root.querySelectorAll('[style]').length, 0, 'no inline style attributes (strict CSP)')
  assert.equal(root.querySelectorAll('style, script').length, 0, 'styles are adopted, never inline')
})

test('year buttons switch the year; arrow keys move the tooltip and announce it', async () => {
  reply = ok()
  const root = await mount({ handle: 'emre', key: 'ogc_pk_aaaaaaaaaaaaaaaaaaaaaaaa' })
  const buttons = [...root.querySelectorAll('button.year')].map((b) => b.textContent)
  assert.deepEqual(buttons, ['Last year', '2026', '2025'])
  calls.length = 0
  reply = ok({ ...DATA, year: 2025 })
  ;(root.querySelectorAll('button.year')[2] as HTMLButtonElement).click()
  await new Promise((r) => setTimeout(r, 20))
  assert.match(calls[0]?.url ?? '', /year=2025/)
  assert.equal(root.querySelector('button[aria-pressed="true"]')?.textContent, '2025')

  const svg = root.querySelector('svg') as unknown as HTMLElement
  svg.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }))
  const tip = root.querySelector('.tooltip') as HTMLElement
  assert.equal(tip.hidden, false)
  assert.match(tip.textContent ?? '', / on 2025-12-/)
  assert.equal(root.querySelector('[aria-live]')?.textContent, tip.textContent)
  assert.equal(root.querySelectorAll('rect.active').length, 1)
})

test('a refused site shows a clear note instead of throwing into the page', async () => {
  reply = () => new Response(JSON.stringify({ error: 'origin_not_allowed' }), { status: 403 })
  const root = await mount({ handle: 'emre', key: 'ogc_pk_aaaaaaaaaaaaaaaaaaaaaaaa' })
  assert.match(root.querySelector('.message')?.textContent ?? '', /not enabled for this embed/)
  reply = () => new Response('{}', { status: 404 })
  assert.match((await mount({ handle: 'nobody', key: 'ogc_pk_aaaaaaaaaaaaaaaaaaaaaaaa' })).querySelector('.message')?.textContent ?? '', /not found/)
  assert.match((await mount({ handle: 'emre' })).querySelector('.message')?.textContent ?? '', /key=/)
})

test('theme css: Tailwind chrome, owner colours as --ogc-level defaults; auto follows the page', () => {
  const auto = sdk.themeCss({}, 'auto')
  assert.match(auto, /prefers-color-scheme: dark/)
  assert.match(auto, /--ogc-level-4: #[0-9a-f]{6}/i)
  assert.match(sdk.themeCss({ theme: 'dark' }, 'owner'), /--ogc-text: #f1f5f9/)
  assert.match(sdk.BASE_CSS, /--ogc-accent: #f97316/)
  assert.match(sdk.BASE_CSS, /--ogc-radius: 0\.5rem/)
})

// Weeks 10-11 drawn in the art's own colour, one theme-level cell in week 12.
const ART = {
  v: 1, title: 'Wave', by: 'emre', palette: ['#e11d48'], blank: false,
  cells: Array.from({ length: 371 }, (_, i) => (i >= 70 && i < 84 ? 5 : i === 84 ? 3 : null)),
  play: { mode: 'loop', timing: { calendarHoldMs: 6000, artHoldMs: 4000, staggerMs: 20 } },
}
const KEY = { handle: 'emre', key: 'ogc_pk_aaaaaaaaaaaaaaaaaaaaaaaa' }
const css = (root: ShadowRoot) => root.adoptedStyleSheets.flatMap((s) => [...s.cssRules].map((r) => r.cssText)).join('\n')

test('live art plays over the days it covers; every real day is still there', async () => {
  reply = ok({ ...DATA, art: ART })
  const root = await mount(KEY)
  assert.equal(root.querySelectorAll('rect.cell').length, 365)
  assert.equal(root.querySelectorAll('.a rect.art').length, 15)
  assert.equal(root.querySelectorAll('.u rect.cell').length, 15, 'the covered days fade the other way')
  assert.equal(root.querySelectorAll('rect.art[fill="#e11d48"]').length, 14)
  assert.equal(root.querySelectorAll('rect.art[data-level="3"]').length, 1)
  assert.equal(root.querySelector('.credit')?.textContent, 'Art by @emre')
  assert.equal(root.querySelector('.label')?.textContent, '10 contributions in the last year')
  assert.match(root.querySelector('svg')?.getAttribute('aria-label') ?? '', /^Art by @emre, alternating with the real calendar: 10 contributions/)
  assert.equal(root.querySelectorAll('[style]').length, 0, 'still no style attributes (strict CSP)')
  assert.match(css(root), /ogca/)
  assert.match(css(root), /animation-delay: 200ms/)
})

test('pointing at the calendar or focusing it shows the real days', async () => {
  reply = ok({ ...DATA, art: ART })
  for (const [mode, after] of [['loop', false], ['reveal', true]] as const) {
    const frame = (await mount({ ...KEY, art: mode })).querySelector('.frame') as HTMLElement
    frame.dispatchEvent(new Event('pointerenter'))
    assert.equal(frame.classList.contains('look'), true, mode)
    frame.dispatchEvent(new Event('pointerleave'))
    assert.equal(frame.classList.contains('look'), after, `${mode}: only a reveal doesn't start over`)
  }
})

test('art="off", a picked year, no art or an unknown format: the plain calendar', async () => {
  for (const [attrs, data] of [
    [{ art: 'off' }, { ...DATA, art: ART }],
    [{ year: '2025' }, { ...DATA, year: 2025, art: ART }],
    [{}, { ...DATA, art: null }],
    [{ art: 'only' }, { ...DATA, art: null }],
    [{}, { ...DATA, art: { ...ART, v: 2 } }],
  ] as const) {
    reply = ok(data)
    const root = await mount({ ...KEY, ...attrs })
    assert.equal(root.querySelectorAll('.art, .credit').length, 0, JSON.stringify(attrs))
    assert.equal(root.querySelectorAll('rect.cell').length, 365)
    assert.doesNotMatch(css(root), /ogca/)
  }
})

test('art="only" is the drawing and its credit, without calendar or numbers', async () => {
  reply = ok({ ...DATA, art: ART })
  const root = await mount({ ...KEY, art: 'only' })
  assert.equal(root.querySelectorAll('rect.art').length, 371)
  assert.equal(root.querySelectorAll('rect.cell, text, button, .streak, .label').length, 0)
  assert.equal(root.querySelector('svg')?.getAttribute('aria-label'), 'Wave. Art by @emre')
  assert.equal(root.querySelector('.credit')?.textContent, 'Art by @emre')
  assert.doesNotMatch(css(root), /ogca/)
})

test('years sit beside the grid when there is room, else above it', async () => {
  reply = ok()
  for (const [width, side] of [[1200, true], [400, false]] as const) {
    Object.defineProperty(sdk.OgcCalendar.prototype, 'clientWidth', { value: width, configurable: true })
    const root = await mount(KEY)
    assert.equal(root.querySelector('.frame')?.classList.contains('side'), side, `${width}px`)
    assert.equal(root.querySelectorAll('.years button').length, 3)
  }
  reply = ok({ ...DATA, years: [2026] })
  Object.defineProperty(sdk.OgcCalendar.prototype, 'clientWidth', { value: 1200, configurable: true })
  assert.equal((await mount(KEY)).querySelector('.side'), null, 'one year: no column')
})

test('doodle: off unless the site asks; Draw paints days with Space, Erase and Clear take it back, nothing is sent', async () => {
  reply = ok()
  const plain = await mount({ handle: 'emre', key: 'ogc_pk_aaaaaaaaaaaaaaaaaaaaaaaa' })
  assert.equal(plain.querySelector('.tools'), null, 'no button without the attribute')

  const root = await mount({ handle: 'emre', key: 'ogc_pk_aaaaaaaaaaaaaaaaaaaaaaaa', doodle: '' })
  calls.length = 0
  const buttons = () => [...root.querySelectorAll('.tools button')] as HTMLButtonElement[]
  const named = (text: string) => buttons().find((b) => b.textContent === text) as HTMLButtonElement
  const svg = root.querySelector('svg') as unknown as HTMLElement
  const key = (k: string) => svg.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }))
  const doodles = () => [...root.querySelectorAll('rect.doodle')].map((r) => r.getAttribute('data-level'))

  key(' ')
  assert.deepEqual(doodles(), [], 'Space does nothing until Draw is on')
  named('Draw').click()
  assert.equal(named('Done').getAttribute('aria-pressed'), 'true')
  assert.match(root.querySelector('[aria-live]')?.textContent ?? '', /Drawing/)
  key(' ')
  key('ArrowLeft')
  ;(root.querySelector('.ink[data-level="2"]') as HTMLButtonElement).click()
  key('Enter')
  assert.deepEqual(doodles(), ['4', '2'])
  assert.ok(root.querySelector('.frame')?.classList.contains('doodled'), 'the calendar steps back behind a doodle')
  key(' ')
  assert.deepEqual(doodles(), ['4', '2'], 'painting a square again replaces it')
  named('Erase').click()
  key(' ')
  assert.deepEqual(doodles(), ['4'])
  named('Clear').click()
  assert.deepEqual(doodles(), [])
  assert.equal(root.querySelector('.frame')?.classList.contains('doodled'), false)
  named('Done').click()
  assert.equal(named('Draw').getAttribute('aria-pressed'), 'false')
  assert.equal(calls.length, 0, 'nothing is sent')
  // The tooltip moves through the CSSOM (allowed under a strict CSP), which happy-dom shows as an attribute.
  assert.equal(root.querySelectorAll('[style]:not(.tooltip)').length, 0, 'no inline style attributes (strict CSP)')
})

test('doodle: a pointer position maps to the cell under it, never to the gaps', async () => {
  const { cellAtPoint } = await import('../src/draw.ts')
  const o = { cellSize: 10, gap: 3, radius: 2 }
  assert.deepEqual(cellAtPoint(28 + 13 * 2 + 5, 16 + 13 * 3 + 5, o, 53), { week: 2, row: 3 })
  assert.equal(cellAtPoint(28 + 11, 20, o, 53), undefined, 'in the gap')
  assert.equal(cellAtPoint(10, 20, o, 53), undefined, 'on the weekday labels')
  assert.equal(cellAtPoint(28 + 13 * 53, 20, o, 53), undefined, 'past the last week')
})

test('guestbook: Leave sends the drawing as 371 digits in a new tab; Guestbook pages through approved ones', async () => {
  const cells = (row: number, level: string) => Array.from({ length: 371 }, (_, i) => (i % 7 === row ? level : '0')).join('')
  const guestbook = { items: [{ id: 'g1', cells: cells(1, '4'), by: 'ada' }, { id: 'g2', cells: cells(5, '2'), by: null }], more: false }
  reply = ok({ ...DATA, guestbook })
  const opened: string[] = []
  ;(globalThis as unknown as { window: { open: (u: string) => void } }).window = { open: (u: string) => void opened.push(u) }
  calls.length = 0
  const root = await mount({ handle: 'emre', key: 'ogc_pk_aaaaaaaaaaaaaaaaaaaaaaaa', api: 'https://api.example', doodle: '' })
  const named = (text: string) => [...root.querySelectorAll('.tools button')].find((b) => b.textContent?.startsWith(text)) as HTMLButtonElement
  const svg = root.querySelector('svg') as unknown as HTMLElement
  const key = (k: string) => svg.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }))

  named('Draw').click()
  named('Leave it for @emre').click()
  assert.equal(opened.length, 0, 'nothing to leave yet')
  key(' ')
  named('Leave it for @emre').click()
  const url = new URL(opened[0] ?? '')
  assert.equal(`${url.origin}${url.pathname}`, 'https://api.example/leave/emre')
  const sent = new URLSearchParams(url.hash.slice(1)).get('d') ?? ''
  assert.match(sent, /^[0-4]{371}$/)
  assert.equal(sent.replace(/0/g, ''), '4', 'exactly the one painted square')

  named('Guestbook (2)').click()
  const shown = () => [...root.querySelectorAll('rect.doodle')].filter((r) => !r.closest('.away')).map((r) => r.getAttribute('data-level'))
  assert.ok(shown().length > 40 && shown().every((l) => l === '4'), 'the first drawing, on the calendar')
  assert.match(root.querySelector('.tools [aria-live]')?.textContent ?? '', /1 of 2 · by @ada/)
  named('▶').click()
  assert.match(root.querySelector('.tools [aria-live]')?.textContent ?? '', /2 of 2 · by a visitor/)
  assert.ok(shown().every((l) => l === '2'))
  named('Guestbook').click()
  assert.deepEqual(shown(), ['4'], 'closed: the visitor\'s own doodle is back')
  assert.equal(calls.length, 1, 'only the one load: leaving and browsing send nothing')
})

test('guestbook: no Leave button when the owner has it off or the site says doodle="local"', async () => {
  reply = ok()
  const off = await mount({ handle: 'emre', key: 'ogc_pk_aaaaaaaaaaaaaaaaaaaaaaaa', doodle: '' })
  assert.equal([...off.querySelectorAll('.tools button')].some((b) => b.textContent?.startsWith('Leave')), false)
  reply = ok({ ...DATA, guestbook: { items: [], more: false } })
  const local = await mount({ handle: 'emre', key: 'ogc_pk_aaaaaaaaaaaaaaaaaaaaaaaa', doodle: 'local' })
  assert.equal([...local.querySelectorAll('.tools button')].some((b) => b.textContent?.startsWith('Leave')), false)
  const noDoodle = await mount({ handle: 'emre', key: 'ogc_pk_aaaaaaaaaaaaaaaaaaaaaaaa' })
  assert.equal(noDoodle.querySelector('.tools'), null, 'no doodle and nothing approved yet: no tools at all')
})
