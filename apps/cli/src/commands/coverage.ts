import type { Coverage } from '@opengitcalendar/types'
import { CliError } from '../errors.ts'
import { ApiError } from '../net/api-error.ts'
import { coverage } from '../net/api.ts'
import { SESSION_ACCOUNT } from '../os/keychain.ts'
import { loadConfig, resolveEndpoint } from '../state/config.ts'
import type { CommandContext } from './types.ts'

/** Hosts the logged-in user's verified sources count; undefined when not logged in. */
export async function sessionCoverage(ctx: CommandContext): Promise<Coverage | undefined> {
  const session = await ctx.deps.secrets.get(SESSION_ACCOUNT)
  if (session === undefined) return undefined
  const api = { endpoint: resolveEndpoint(await loadConfig(ctx.deps.stateDir), ctx.env), fetch: ctx.deps.fetch }
  try {
    return await coverage(api, { session })
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) throw new CliError('your login has expired: run `opengitcalendar login`')
    throw error
  }
}

export const NOT_LOGGED_IN_NOTE = 'Not logged in: repos your verified GitHub or GitLab sync already counts cannot be left out yet. Sync leaves them out anyway.\n'
