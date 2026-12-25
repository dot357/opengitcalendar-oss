import { z } from 'zod'
import { ART_CELLS, ART_PALETTE_BASE, MAX_ART_COLORS, GUESTBOOK_DRAWING } from './art-constants.ts'

/** A fixed colour, `#rrggbb` (stored lower case). Same in light and dark mode. */
export const ArtColor = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, 'Use #rrggbb')
  .transform((c) => c.toLowerCase())

/**
 * One cell:
 * - null: transparent, the real day shows through (an empty square on a blank canvas);
 * - 0-4: the theme's colour for that level (follows every theme and light/dark);
 * - 5 and up: the art's own palette, palette[cell - 5] (a fixed colour).
 */
export const ArtCell = z.number().int().min(0).max(ART_PALETTE_BASE - 1 + MAX_ART_COLORS).nullable()
export type ArtCell = z.infer<typeof ArtCell>

/**
 * The art itself. `cells` is column by column: index = week * 7 + row, row 0
 * the calendar's top row. Week 52 is the rightmost (latest) column. Never
 * touches contribution data: art lives in its own table and endpoint.
 */
export const Art = z
  .strictObject({
    v: z.literal(1),
    /** The art's own colours, picked from the editor's palettes or freely. */
    palette: z.array(ArtColor).max(MAX_ART_COLORS).default([]),
    /** Blank canvas: while the art shows, clear cells are empty squares, not the real days. */
    blank: z.boolean().default(false),
    cells: z.array(ArtCell).length(ART_CELLS),
  })
  .refine((a) => a.cells.some((c) => c !== null), { message: 'Art needs at least one drawn cell' })
  .refine((a) => a.cells.every((c) => c === null || c < ART_PALETTE_BASE + a.palette.length), { message: 'A cell uses a colour the palette does not have' })
export type Art = z.infer<typeof Art>

/** The art's name, shown in the gallery: 1-60 characters, no control characters. */
export const ArtTitle = z
  .string()
  .trim()
  .min(1)
  .max(60)
  .refine((s) => !/\p{Cc}/u.test(s), { message: 'No control characters' })

export const SaveArt = z.strictObject({ title: ArtTitle, art: Art })
export type SaveArt = z.infer<typeof SaveArt>

/** PUT /v1/me/art. `templateOf`: the gallery art this one started from; null removes the credit, absent keeps it. */
export const SaveArtRequest = SaveArt.extend({ templateOf: z.string().max(64).nullable().optional() })

/** Why someone reports a gallery art. */
export const ArtReportReason = z.enum(['hateful', 'sexual', 'brand', 'other'])
export type ArtReportReason = z.infer<typeof ArtReportReason>
export const ArtReport = z.strictObject({ reason: ArtReportReason })

/** POST /v1/guestbook/:handle: a drawing in theme levels, at least one cell painted. */
/** POST /v1/me/guestbook/bulk: one action on up to 50 drawings from the owner's inbox. */
export const GuestbookBulk = z.strictObject({
  action: z.enum(['approve', 'delete']),
  ids: z.array(z.string().min(1).max(64)).min(1).max(50),
})

export const LeaveDrawing = z.strictObject({
  cells: z.string().regex(GUESTBOOK_DRAWING).refine((c) => /[1-4]/.test(c), 'Draw something first'),
})

/**
 * Loop timings (spec 05): how long the calendar and the art stay up, and the
 * delay from one column to the next. Defaults are free; changing them is Pro (D9).
 */
export const ArtTiming = z.strictObject({
  calendarHoldMs: z.number().int().min(2000).max(30000),
  artHoldMs: z.number().int().min(2000).max(30000),
  staggerMs: z.number().int().min(5).max(80),
})
export type ArtTiming = z.infer<typeof ArtTiming>

/**
 * loop: calendar and art take turns, forever. reveal: the art first, then the
 * calendar. outro: the calendar first, then the art.
 */
export const ArtMode = z.enum(['loop', 'reveal', 'outro'])
export type ArtMode = z.infer<typeof ArtMode>

/** How the owner's live art plays on the embed, the art card and the profile. `timing: null` = the defaults. */
export const ArtPlay = z.strictObject({ mode: ArtMode, timing: ArtTiming.nullable() })
export type ArtPlay = z.infer<typeof ArtPlay>

export const DEFAULT_ART_PLAY: ArtPlay = { mode: 'loop', timing: null }
