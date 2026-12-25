import { homedir } from 'node:os'
import { createLogger, jsonFormatter, parseLevel, prettyFormatter, type Logger } from '@opengitcalendar/log'
import type { Writer } from '../cli.ts'
import { CliError } from '../errors.ts'

/**
 * CLI logs go to the local stderr only. There is no telemetry and nothing is
 * exported (PRIVACY.md, EGRESS-06). Env:
 *   OGC_LOG_LEVEL   debug | info | warn | error   (default warn)
 *   OGC_LOG_FORMAT  pretty | json                 (default pretty)
 *   OGC_DEBUG=1     full messages and stack traces for every error, local only
 */
export function createCliLogger(err: Writer, env: NodeJS.ProcessEnv, home: string = homedir()): Logger {
  const debug = env.OGC_DEBUG === '1'
  return createLogger({
    sink: (line) => err.write(`${maskHome(line, home)}\n`),
    level: debug ? 'debug' : parseLevel(env.OGC_LOG_LEVEL, 'warn'),
    format: env.OGC_LOG_FORMAT === 'json' ? jsonFormatter : prettyFormatter,
    errors: (error) => ({ message: debug || error instanceof CliError, stack: debug }),
  })
}

/**
 * Replaces the home directory with `~` in every log line. Raw fs errors (only
 * shown with OGC_DEBUG=1) carry absolute paths, and the home path names the OS
 * user (EGRESS-04).
 */
export function maskHome(line: string, home: string): string {
  if (home.length < 2) return line
  const variants = new Set([home, home.replace(/\\/g, '/'), JSON.stringify(home).slice(1, -1)])
  let out = line
  for (const variant of variants) out = out.split(variant).join('~')
  return out
}
