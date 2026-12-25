import type { ArtTiming } from './art.ts'

// Apart from the schemas in art.ts: the embed uses these, and one import from a
// file with zod in it would put all of zod in the script other sites load.

/** Calendar art (OGC-8/OGC-10): 7 rows by 53 weeks, as wide as a year's calendar. */
export const ART_ROWS = 7
export const ART_WEEKS = 53
export const ART_CELLS = ART_ROWS * ART_WEEKS

/** The first cell value that means a palette colour: palette[cell - ART_PALETTE_BASE]. */
export const ART_PALETTE_BASE = 5

/** Colours an art may add beyond the theme's levels (user 2026-12-13). */
export const MAX_ART_COLORS = 16

export const DEFAULT_ART_TIMING: ArtTiming = { calendarHoldMs: 6000, artHoldMs: 4000, staggerMs: 20 }

/**
 * A drawing left on someone's calendar (OGC-8 P9): the 53x7 art grid as one
 * digit per cell, week by week, 0 = clear and 1-4 = the owner's theme levels.
 * No own colours. The same text travels in the /leave link.
 */
export const GUESTBOOK_DRAWING = /^[0-4]{371}$/
