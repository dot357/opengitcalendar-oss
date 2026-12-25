import { profile as fetchProfile } from '../net/api.ts'
import { SESSION_ACCOUNT } from '../os/keychain.ts'
import { loadConfig, resolveEndpoint } from '../state/config.ts'
import { EXIT, NotLoggedInError, UsageError, parse, printJson } from './args.ts'
import type { Command } from './types.ts'

const USAGE = 'opengitcalendar profile [--public | --private] [--json]'

/** Your handle, whether your card is public, and the card URL to embed. --public/--private change visibility. */
export const profile: Command = async ({ args, out, env, deps }) => {
  const { values } = parse(args, { public: { type: 'boolean' }, private: { type: 'boolean' }, json: { type: 'boolean' } }, USAGE)
  if (values.public === true && values.private === true) throw new UsageError(`Usage: ${USAGE}`)
  const token = await deps.secrets.get(SESSION_ACCOUNT)
  if (token === undefined) throw new NotLoggedInError()
  const config = await loadConfig(deps.stateDir)
  const endpoint = resolveEndpoint(config, env)
  const update = values.public === true ? { public: true } : values.private === true ? { public: false } : undefined
  const me = await fetchProfile({ endpoint, fetch: deps.fetch }, token, update)
  const cardUrl = new URL(`/u/${me.handle}/calendar.svg`, endpoint).href
  if (values.json === true) {
    printJson(out, { handle: me.handle, public: me.public, claimed: me.claimed, cardUrl })
    return EXIT.ok
  }
  out.write(`Handle: ${me.handle}\nCard: ${me.public ? 'public' : 'private (run `opengitcalendar profile --public` to publish it)'}\n`)
  out.write(`Card URL: ${cardUrl}\nMarkdown: ![Open Git Calendar](${cardUrl})\n`)
  return EXIT.ok
}
