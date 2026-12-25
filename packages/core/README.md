# @opengitcalendar/core

> Part of [Open Git Calendar](https://opengitcalendar.com). This is a building block
> shared by the other packages. To count your commits, use the CLI
> ([`opengitcalendar`](https://www.npmjs.com/package/opengitcalendar)); to show your
> calendar on a site, use [`@opengitcalendar/sdk`](https://www.npmjs.com/package/@opengitcalendar/sdk).
>
> [Source](https://github.com/dot357/opengitcalendar-oss/tree/main/packages/core) ·
> [Issues](https://github.com/dot357/opengitcalendar-oss/issues)


Pure logic for Open Git Calendar: activity levels, merge modes and the SVG calendar renderer. No I/O, no network.

License: MIT.

## API

```ts
import { mergeSources, renderCalendar } from '@opengitcalendar/core'

const days = mergeSources([{ provider: 'github', days: [{ date: '2026-11-20', value: 3 }] }], 'merged')
const svg = renderCalendar({ days, kind: 'counts' }, { theme: 'dark', end: '2026-11-20' })
```

- `toLevels(days)`: counts to levels 0-4 by quartiles of the active days; days at the maximum are always 4.
- `mergeSources(sources, 'merged' | 'dominant')`: sum per day; `dominant` also names the busiest provider, which colours the cell.
- `renderCalendar(data, options)`: a self-contained SVG (no script, no external fonts or images). Options: `theme` (`light`, `dark`, `github`, `gitlab`), `colors` (hex overrides for `background`, `border`, `text`, `muted`; anything else is ignored), `year` or `end`, `weekStart` (0 Sunday, 1 Monday), `title`, `hideTitle`, `hideLegend`, `radius`, `animate`. Every user string is XML-escaped.
- The fade-in is CSS only, under 1.5 s, and off under `prefers-reduced-motion`.

## Credits

The card conventions (named themes, per-colour overrides that come from query parameters, README-safe SVG) follow [anuraghazra/github-readme-stats](https://github.com/anuraghazra/github-readme-stats) (MIT). No code was copied.
