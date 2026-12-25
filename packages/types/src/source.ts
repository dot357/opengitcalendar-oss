import { z } from 'zod'

/** Opaque id the server assigned to a source. Never a repo name, URL or email. */
export const SourceId = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/)
export type SourceId = z.infer<typeof SourceId>
