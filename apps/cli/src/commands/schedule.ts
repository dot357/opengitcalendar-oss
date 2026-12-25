import { randomInt } from 'node:crypto'
import { CliError } from '../errors.ts'
import { loadConfig, resolveEndpoint, saveConfig } from '../state/config.ts'
import { EXIT, UsageError, parse, printJson } from './args.ts'
import type { Command } from './types.ts'

const USAGE = 'opengitcalendar schedule install [--hour 0-23] | remove | status [--json]'

/**
 * Daily background sync. The time is a random minute (so not every install
 * hits the API at once); --hour picks the hour, default a random one between
 * 12 and 22 local time.
 */
export const schedule: Command = async (ctx) => {
  const [sub, ...rest] = ctx.args
  const { deps } = ctx
  switch (sub) {
    case 'install': {
      const { values } = parse(rest, { hour: { type: 'string' } }, USAGE)
      const hour = values.hour === undefined ? randomInt(12, 23) : Number(values.hour)
      if (!Number.isInteger(hour) || hour < 0 || hour > 23) throw new UsageError('--hour takes 0-23')
      const entry = deps.entry()
      if (/[\\/]_npx[\\/]/.test(entry.script)) throw new CliError('scheduling needs an installed CLI: run `npm install -g opengitcalendar`, then try again')
      // The job has no shell env: keep the API URL in config.json (no secrets there).
      const config = await loadConfig(deps.stateDir)
      const endpoint = resolveEndpoint(config, ctx.env)
      if (ctx.env.OGC_API_URL !== undefined && config.endpoint !== endpoint.href) {
        config.endpoint = endpoint.href
        await saveConfig(deps.stateDir, config)
      }
      const minute = randomInt(0, 60)
      await deps.scheduler.install({ ...entry, hour, minute })
      ctx.out.write(`Scheduled a daily sync at ${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}. Its output goes to sync.log in the state folder.\n`)
      return EXIT.ok
    }
    case 'remove':
      parse(rest, {}, USAGE)
      await deps.scheduler.remove()
      ctx.out.write('Removed the daily sync.\n')
      return EXIT.ok
    case 'status': {
      const { values } = parse(rest, { json: { type: 'boolean' } }, USAGE)
      const installed = await deps.scheduler.installed()
      if (values.json === true) printJson(ctx.out, { installed })
      else ctx.out.write(installed ? 'Daily sync is scheduled. Its output goes to sync.log in the state folder.\n' : 'No daily sync scheduled.\n')
      return EXIT.ok
    }
    default:
      throw new UsageError(`Usage: ${USAGE}`)
  }
}
