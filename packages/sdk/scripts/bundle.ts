// One self-contained ES module (core bundled) for /sdk/v1/ogc.js and npm's ./ogc.js.
// Fails the build if the bundle grows past the budget or contains a banned API.
import { build } from 'esbuild'
import { readFileSync } from 'node:fs'

const out = new URL('../dist/cdn/ogc.js', import.meta.url).pathname
await build({
  entryPoints: [new URL('../src/auto.ts', import.meta.url).pathname],
  outfile: out,
  bundle: true,
  format: 'esm',
  target: 'es2022',
  minify: true,
  legalComments: 'none',
  logLevel: 'warning',
})
const code = readFileSync(out, 'utf8')
const BUDGET = 40_000
if (code.length > BUDGET) throw new Error(`ogc.js is ${code.length} bytes, over the ${BUDGET} budget`)
for (const banned of ['eval(', 'new Function', 'document.cookie', 'localStorage', 'sessionStorage', 'innerHTML', 'setAttribute("style"']) {
  if (code.includes(banned)) throw new Error(`ogc.js contains ${banned}`)
}
process.stdout.write(`ogc.js: ${code.length} bytes\n`)
