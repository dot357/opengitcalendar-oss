import { test } from 'node:test'
import assert from 'node:assert/strict'
import { escapeXml } from '../src/render/escape.ts'
import { parseColor, resolveTheme } from '../src/render/themes.ts'

test('escapes markup characters', () => {
  assert.equal(escapeXml(`<script>alert("x")</script> & 'y'`), '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;y&#39;')
})

test('drops characters XML does not allow', () => {
  assert.equal(escapeXml('a\u0000b\u001Fc\tok'), 'abc\tok')
})

test('colour overrides accept only hex', () => {
  assert.equal(parseColor('FFF'), '#fff')
  assert.equal(parseColor('#12345678'), '#12345678')
  for (const bad of ['red', '#ggg', '#fff;}</style><script>', 'url(x)', '#12345']) {
    assert.equal(parseColor(bad), undefined, bad)
  }
})

test('invalid overrides fall back to the theme colour', () => {
  const theme = resolveTheme('dark', { background: '}</style>', text: '00ff00' })
  assert.equal(theme.background, '#0d1117')
  assert.equal(theme.text, '#00ff00')
})
