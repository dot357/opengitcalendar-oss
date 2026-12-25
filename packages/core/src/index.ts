// Core stays pure: no I/O, no network, no dependencies beyond
// @opengitcalendar/types (spec 03).
export { DEFAULT_ART_TIMING } from '@opengitcalendar/types'
export type { Art, ArtMode, ArtTiming, Payload, PayloadDay, Level, IsoDate } from '@opengitcalendar/types'
export { toLevels, asLevels } from './levels.ts'
export { mergeSources, type MergeMode, type MergedDay, type Overlap, type SourceDays } from './merge.ts'
export { artCellAt, artCss, artDelay, artLabel, calendarGrid, renderArt, renderCalendar, renderReveal, type ArtCardOptions, type CalendarData, type CalendarGrid, type GridCell, type LegendSource, type RenderOptions, type RevealMode, type RevealOptions } from './render/calendar.ts'
export { escapeXml } from './render/escape.ts'
export {
  THEMES,
  THEME_INFO,
  PROVIDER_LEVELS,
  SOURCE_COLORS,
  shade,
  isThemeName,
  parseColor,
  resolveTheme,
  type Theme,
  type ThemeName,
  type ThemeOverrides,
  type ThemeTier,
  type Palette,
} from './render/themes.ts'
export { computeStats, percentages, streakProvenance, type Stats, type StreakProvenance, type VerifiedStreaks } from './stats.ts'
export { renderSplitBar, type SplitItem, type SplitOptions } from './render/split.ts'
export { renderStatsCard, type StatsCardOptions, type StatsSource, type Trust } from './render/stats-card.ts'
export { area, cellAt, cellIndex, compact, emptyDrawing, line, mirrored, paint, record, redo, shadeCells, shadesOf, startHistory, undo, useColor, type Drawing, type History, type Ink } from './art/edit.ts'
export { COLOR_SETS, type ColorSet } from './art/palettes.ts'
