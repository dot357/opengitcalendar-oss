import { pollDeviceToken, requestDeviceCode, signOut } from '../net/api.ts'
import { SESSION_ACCOUNT } from '../os/keychain.ts'
import { loadConfig, resolveEndpoint } from '../state/config.ts'
import { CliError } from '../errors.ts'
import { EXIT, parse, printJson } from './args.ts'
import type { Command } from './types.ts'

const LOGIN_USAGE = 'opengitcalendar login [--open] [--json]'

/**
 * Device-code login (D4): print a code, the human approves it in the browser,
 * the session token goes to the keychain. No password ever touches the CLI.
 */
export const login: Command = async ({ args, out, env, deps }) => {
  const { values } = parse(args, { open: { type: 'boolean' }, json: { type: 'boolean' } }, LOGIN_USAGE)
  const api = { endpoint: resolveEndpoint(await loadConfig(deps.stateDir), env), fetch: deps.fetch }
  const code = await requestDeviceCode(api)
  const link = code.verificationUriComplete ?? code.verificationUri
  if (values.json === true) {
    printJson(out, { verificationUri: code.verificationUri, verificationUriComplete: code.verificationUriComplete ?? null, userCode: code.userCode, expiresIn: code.expiresIn })
  } else {
    out.write(`Open this link in your browser and approve the code ${code.userCode}:\n  ${link}\n`)
    out.write(`This window continues by itself once you approve (Ctrl+C to cancel).${values.open === true ? '' : ' Tip: `opengitcalendar login --open` opens the browser for you.'}\n`)
  }
  if (values.open === true) await deps.openUrl(link).catch(() => out.write('Could not open a browser; open the link yourself.\n'))

  let interval = code.interval * 1000
  const deadline = deps.now().getTime() + code.expiresIn * 1000
  while (deps.now().getTime() < deadline) {
    await deps.sleep(interval)
    const result = await pollDeviceToken(api, code.deviceCode)
    if (result.status === 'approved') {
      await deps.secrets.set(SESSION_ACCOUNT, result.token)
      out.write(values.json === true ? `${JSON.stringify({ loggedIn: true })}\n` : 'Logged in.\n')
      return EXIT.ok
    }
    if (result.status === 'slow_down') interval += 5000
    if (result.status === 'denied') throw new CliError('login was denied in the browser')
    if (result.status === 'expired') break
  }
  throw new CliError('the login code expired; run `opengitcalendar login` again')
}

/** Ends the session on the server and forgets it locally. Upload tokens stay, so scheduled syncs keep working. */
export const logout: Command = async ({ args, out, env, deps }) => {
  parse(args, {}, 'opengitcalendar logout')
  const session = await deps.secrets.get(SESSION_ACCOUNT)
  if (session !== undefined) {
    const api = { endpoint: resolveEndpoint(await loadConfig(deps.stateDir), env), fetch: deps.fetch }
    try {
      await signOut(api, session)
    } finally {
      await deps.secrets.delete(SESSION_ACCOUNT)
    }
  }
  out.write('Logged out. Sources keep syncing; remove one with `opengitcalendar source remove <id>`.\n')
  return EXIT.ok
}
