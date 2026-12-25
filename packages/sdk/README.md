# Open Git Calendar embed

**Your whole contribution calendar, live on your own site.**

`<ogc-calendar>` is a small web component that shows your
[Open Git Calendar](https://opengitcalendar.com): GitHub, GitLab and the commits
the CLI counts on your machine, in one calendar. Tooltips, a year switcher,
light and dark, and your calendar art if you made some.

[![npm](https://img.shields.io/npm/v/@opengitcalendar/sdk)](https://www.npmjs.com/package/@opengitcalendar/sdk)
[![license](https://img.shields.io/npm/l/@opengitcalendar/sdk)](https://github.com/dot357/opengitcalendar-oss/blob/main/LICENSE)

[Website](https://opengitcalendar.com) ·
[Source](https://github.com/dot357/opengitcalendar-oss/tree/main/packages/sdk) ·
[Issues](https://github.com/dot357/opengitcalendar-oss/issues)

- **Private by design:** no cookies, no storage, no third-party requests. One
  request, to `/v1/sdk/:handle`.
- **CSP-friendly:** no `eval`, no inline scripts or `style` attributes (styles
  are adopted stylesheets).
- **Fits your page:** Shadow DOM, so your CSS doesn't leak in; restyle it with
  CSS variables or `::part()`.
- **Accessible:** arrow keys move through the days, and each count is read out.

## Embed

1. On opengitcalendar.com, open your **Dashboard → Embed**, create a key and enter your site (`https://your.site`). The `www.` name counts as the same site, and `localhost` always works for testing.
2. Add to your page:

```html
<script type="module" src="https://opengitcalendar.com/sdk/v1/ogc.js"></script>
<ogc-calendar handle="your-handle" key="ogc_pk_…"></ogc-calendar>
```

`/sdk/v1/ogc.js` follows the latest 0.x release. To pin a version, install from npm (`npm i @opengitcalendar/sdk`) and either `import '@opengitcalendar/sdk/ogc.js'` (registers the element) or `import { define } from '@opengitcalendar/sdk'`.

The key is public: it is in your page's source. The site list is what protects it. The browser enforces it via the `Origin` header, so it limits where the widget works; it does not hide data (the same data is on your public cards).

## Attributes

| Attribute | Default | |
|---|---|---|
| `handle` | – | Your profile handle |
| `key` | – | Your embed key |
| `theme` | `auto` | `auto` (follows the visitor's light/dark), `light`, `dark`, `owner` (your saved card theme) |
| `art` | the owner's setting | Calendar art the owner put live: `loop`, `reveal` (art first), `outro` (art last), `only` (just the art) or `off` |
| `doodle` | off | Add it (`<ogc-calendar … doodle>`) to give visitors a **Draw** button: they paint on the calendar in its colours with mouse, touch or keyboard. Only on their screen: nothing is sent or stored, and it's gone on reload. With your **guestbook** on (Dashboard), a **Leave it for @you** button opens Open Git Calendar in a new tab with the drawing; the visitor signs in there and sends it, and you approve it before it shows. `doodle="local"` keeps the Draw button but never offers to send. For a host page that wants to hand the drawing on itself, `element.doodle()` returns it as 371 digits (`week * 7 + row`, 0 empty, 1-4 the shades), or `null` when nothing is painted |
| `year` | – | A calendar year; without it, the last 12 months |
| `week-start` | `sunday` | `sunday` or `monday` |
| `cell-size` / `gap` / `radius` | `10` / `3` / `2` | Cell geometry in px |
| `api` | `https://opengitcalendar.com` | Another server (testing) |

Once you approve guestbook drawings, a **Guestbook** button pages through them on the calendar, with or without `doodle`.

## Calendar art

If you drew art in Open Git Calendar and put it live, it plays over the last 12 months. It never changes a count and always shows "Art by @handle". Pointing at the calendar or focusing it shows the real days; visitors who prefer reduced motion see only the calendar. A picked year never has art.

## Styling

Every visual value is a CSS custom property. The defaults are Tailwind's (slate text, `rounded-lg`, `text-sm`, orange accent). Set them on the element:

```css
ogc-calendar {
  --ogc-font-family: Inter, sans-serif;
  --ogc-accent: #4f46e5;
  --ogc-level-4: #166534;
}
```

| Variable | Default (light) |
|---|---|
| `--ogc-font-family` | Tailwind `font-sans` |
| `--ogc-font-size` / `--ogc-small-font-size` | `0.875rem` / `0.75rem` |
| `--ogc-text` / `--ogc-muted` | `#0f172a` / `#64748b` (dark: `#f1f5f9` / `#94a3b8`) |
| `--ogc-bg` | `transparent` |
| `--ogc-border` / `--ogc-border-width` | `#e2e8f0` / `1px` |
| `--ogc-radius` / `--ogc-padding` / `--ogc-gap` | `0.5rem` / `1rem` / `0.5rem` |
| `--ogc-shadow` | `none` |
| `--ogc-width` | `fit-content`: as wide as the calendar, never wider than its container. `100%` fills it |
| `--ogc-accent` / `--ogc-accent-text` | `#f97316` / `#ffffff` (selected year) |
| `--ogc-button-bg` / `--ogc-button-text` / `--ogc-button-radius` | `transparent` / muted / `0.375rem` |
| `--ogc-focus` | the accent (focus ring, active cell) |
| `--ogc-tooltip-bg` / `--ogc-tooltip-text` / `--ogc-tooltip-radius` | `#0f172a` / `#f8fafc` / `0.375rem` |
| `--ogc-level-0` … `--ogc-level-4` | the theme's five cell colours |

Parts for `::part()`: `frame`, `head`, `label`, `years`, `year`, `grid`, `cell`, `tooltip`, `foot`, `streak`, `brand`, `message`, `tools`, `doodle`.

## Keyboard and screen readers

Tab to the calendar, then use the arrow keys: each day's count is shown and read out. With `doodle`, press **Draw**, pick a colour, then move with the arrow keys and press Space or Enter to paint.

MIT licensed.
