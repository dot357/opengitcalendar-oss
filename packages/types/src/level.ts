import { z } from 'zod'

/** Activity level shown in the calendar: 0 (none) to 4 (most). */
export const Level = z.number().int().min(0).max(4)
export type Level = z.infer<typeof Level>
