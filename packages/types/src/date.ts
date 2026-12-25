import { z } from 'zod'

/** Calendar day in UTC, `YYYY-MM-DD`. The only time unit that ever leaves a machine. */
export const IsoDate = z.iso.date()
export type IsoDate = z.infer<typeof IsoDate>
