import { z } from 'zod'

/**
 * Hosts whose commits a user's verified (OAuth-synced) sources already count.
 * The CLI never counts a repo whose origin is on one of these hosts: the same
 * commits would be reported twice (user 2026-12-07: no double reporting).
 * Only providers and host names; the CLI does the matching on the machine.
 */
export const Coverage = z.strictObject({
  covered: z.array(z.strictObject({ provider: z.enum(['github', 'gitlab']), host: z.string().min(1).max(253) })),
})
export type Coverage = z.infer<typeof Coverage>
