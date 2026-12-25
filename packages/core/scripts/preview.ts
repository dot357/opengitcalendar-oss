// Dev only (not published). Renders the calendar for eyeballing.
//
//   node scripts/preview.ts           writes preview/*.svg
//   node scripts/preview.ts --serve   live page on http://127.0.0.1:4321 (pnpm dev
//                                     restarts it on every save; the page reloads)
//
// Data: fake fixtures, plus every <repo>/.dev-data/*.json (from
// scripts/dev/github-calendar.sh), e.g. your own GitHub calendar.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { mergeSources, type MergeMode, type SourceDays } from '../src/merge.ts'
import { renderCalendar, type RenderOptions } from '../src/render/calendar.ts'
import { renderSplitBar } from '../src/render/split.ts'
import { renderStatsCard } from '../src/render/stats-card.ts'
import { computeStats } from '../src/stats.ts'
import { escapeXml } from '../src/render/escape.ts'
import { THEMES, type ThemeName } from '../src/render/themes.ts'
import { LEGEND, SOURCES } from '../test/fixtures.ts'

const here = dirname(fileURLToPath(import.meta.url))
const pkgRoot = join(here, '..')
const repoRoot = join(pkgRoot, '..', '..')
const PORT = Number(process.env.PORT ?? 4321)

interface Card {
  name: string
  svg: string
}

function loadDevData(): { name: string; sources: SourceDays[] }[] {
  const dir = join(repoRoot, '.dev-data')
  if (!existsSync(dir)) return []
  return readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => ({ name: f.replace(/\.json$/, ''), sources: [JSON.parse(readFileSync(join(dir, f), 'utf8')) as SourceDays] }))
}

function cards(): Card[] {
  const out: Card[] = []
  const themes = Object.keys(THEMES) as ThemeName[]
  for (const data of loadDevData()) {
    const days = mergeSources(data.sources, 'merged')
    const year = /-(\d{4})$/.exec(data.name)?.[1]
    const options: RenderOptions = year === undefined ? {} : { year: Number(year) }
    for (const theme of themes) {
      out.push({ name: `${data.name} · ${theme}`, svg: renderCalendar({ days, kind: 'counts' }, { ...options, theme }) })
    }
  }
  const modes: MergeMode[] = ['merged', 'dominant']
  for (const mode of modes) {
    for (const theme of themes) {
      const options: RenderOptions = mode === 'dominant' ? { theme, sources: LEGEND } : { theme }
      out.push({ name: `fake · ${mode} · ${theme}`, svg: renderCalendar({ days: mergeSources(SOURCES, mode), kind: 'counts' }, options) })
    }
  }
  const today = '2026-11-20'
  const totals = SOURCES.map((src, i) => ({ key: src.key ?? src.provider, label: LEGEND[i]?.label ?? src.provider, value: src.days.reduce((n, d) => n + d.value, 0) }))
  const trust = ['verified', 'self-reported', 'flagged'] as const
  const statsSources = SOURCES.map((src, i) => ({ label: LEGEND[i]?.label ?? src.provider, provider: src.provider, trust: trust[i % 3] ?? 'self-reported' }))
  for (const theme of ['light', 'dark'] as const) {
    out.push({ name: `fake · split bar · ${theme}`, svg: renderSplitBar(totals, { theme }) })
    out.push({ name: `fake · stats · ${theme}`, svg: renderStatsCard(computeStats(mergeSources(SOURCES, 'merged'), today), statsSources, { theme, period: 'last 12 months' }) })
  }
  for (const data of loadDevData()) {
    const days = mergeSources(data.sources, 'merged')
    const end = days.at(-1)?.date ?? today
    out.push({ name: `${data.name} · stats`, svg: renderStatsCard(computeStats(days, end), [{ label: data.name, provider: data.sources[0]?.provider ?? 'git', trust: 'verified' }], { period: 'last 12 months' }) })
  }
  const levels = mergeSources(SOURCES, 'merged').map((d) => ({ ...d, value: Math.min(4, d.value) }))
  out.push({ name: 'fake · levels · dark · Monday', svg: renderCalendar({ days: levels, kind: 'levels' }, { theme: 'dark', weekStart: 1 }) })
  return out
}

function page(list: Card[], version: string): string {
  const items = list
    // <img> like a README embed: each SVG's <style> stays inside its own image.
    .map((c) => `<figure><figcaption>${escapeXml(c.name)}</figcaption><img alt="" src="data:image/svg+xml;base64,${Buffer.from(c.svg).toString('base64')}"></figure>`)
    .join('\n')
  return `<!doctype html><meta charset="utf-8"><title>Open Git Calendar preview</title>
<style>body{font:14px system-ui,sans-serif;margin:24px;background:#f6f8fa}figure{margin:0 0 24px}figcaption{margin-bottom:6px;color:#57606a}</style>
<h1>Calendar preview</h1>${items}
<script>let v=${JSON.stringify(version)};setInterval(async()=>{try{const r=await fetch('/version');const t=await r.text();if(t!==v)location.reload()}catch{}},1000)</script>`
}

if (process.argv.includes('--serve')) {
  const version = String(Date.now())
  createServer((req, res) => {
    if (req.url === '/version') {
      res.writeHead(200, { 'content-type': 'text/plain' }).end(version)
      return
    }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(page(cards(), version))
  }).listen(PORT, '127.0.0.1', () => {
    console.log(`Calendar preview: http://127.0.0.1:${PORT}`)
  })
} else {
  const outDir = join(pkgRoot, 'preview')
  mkdirSync(outDir, { recursive: true })
  for (const card of cards()) {
    const file = `${card.name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.svg`
    writeFileSync(join(outDir, file), card.svg)
  }
  console.log(`Wrote ${cards().length} SVGs to ${outDir}`)
}
