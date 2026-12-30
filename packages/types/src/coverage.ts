import { z } from 'zod'
import { IsoDate } from './date.ts'
import { SourceId } from './source.ts'

/**
 * Hosts whose commits a user's verified (OAuth-synced) sources already count.
 * The CLI never counts a repo whose origin is on one of these hosts: the same
 * commits would be reported twice (user 2026-12-07: no double reporting).
 * Only providers and host names; the CLI does the matching on the machine.
 *
 * With `?locked=1` (OGC-31; older CLIs refuse unknown keys) it also says what
 * locked sources hold. `until`: a locked GitHub/GitLab source counts this host
 * up to and including that day, so only later commits count. `locked`: ids of
 * the user's locked CLI sources, whose commits this machine must not count
 * again under another source.
 */
export const Coverage = z.strictObject({
  covered: z.array(z.strictObject({ provider: z.enum(['github', 'gitlab']), host: z.string().min(1).max(253), until: IsoDate.optional() })),
  locked: z.array(SourceId).optional(),
})
export type Coverage = z.infer<typeof Coverage>
