import { SESSION_ACCOUNT } from '../os/keychain.ts'
import { loadConfig, resolveEndpoint } from '../state/config.ts'
import { EXIT, parse, printJson } from './args.ts'
import type { Command } from './types.ts'

/** Local state only: no network call, no paths or emails (repo and email counts instead). */
export const status: Command = async ({ args, out, env, deps }) => {
  const { values } = parse(args, { json: { type: 'boolean' } }, 'opengitcalendar status [--json]')
  const config = await loadConfig(deps.stateDir)
  const loggedIn = (await deps.secrets.get(SESSION_ACCOUNT)) !== undefined
  const report = {
    loggedIn,
    // The hosted service is the default, so this is false only for an unusable OGC_API_URL or config endpoint.
    apiConfigured: endpointUsable(config, env),
    sources: config.sources.map((s) => ({ sourceId: s.sourceId, label: s.label, kind: s.kind, repos: s.repos.length, emails: s.emails.length, lastSync: s.lastSync ?? null })),
  }
  if (values.json === true) {
    printJson(out, report)
    return EXIT.ok
  }
  out.write(`Logged in: ${loggedIn ? 'yes' : 'no (run `opengitcalendar login`)'}\n`)
  if (!report.apiConfigured) out.write('API URL: invalid (check OGC_API_URL or the config endpoint)\n')
  out.write(`Sources: ${report.sources.length}\n`)
  for (const s of report.sources) out.write(`  ${s.sourceId}  ${s.label}  ${s.kind}  ${s.repos} repos  last sync ${s.lastSync ?? 'never'}\n`)
  return EXIT.ok
}

function endpointUsable(config: Parameters<typeof resolveEndpoint>[0], env: NodeJS.ProcessEnv): boolean {
  try {
    resolveEndpoint(config, env)
    return true
  } catch {
    return false
  }
}
