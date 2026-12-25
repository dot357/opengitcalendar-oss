import { parseArgs, type ParseArgsConfig } from 'node:util'
import { CliError } from '../errors.ts'

/** Bad command line. Exit code 2. The message never repeats what the user typed (it could be a token). */
export class UsageError extends CliError {
  constructor(message: string) {
    super(message)
    this.name = 'UsageError'
  }
}

type Options = NonNullable<ParseArgsConfig['options']>

/** Strict per-command parsing. node's own errors quote the bad option, so they are replaced. */
export function parse<O extends Options>(args: string[], options: O, usage: string) {
  try {
    return parseArgs({ args, options, allowPositionals: true, strict: true })
  } catch {
    throw new UsageError(`unknown or malformed option. Usage: ${usage}`)
  }
}

/** Exit codes (spec 05). */
export const EXIT = { ok: 0, failed: 1, usage: 2, notLoggedIn: 3, incomplete: 4 } as const

export class NotLoggedInError extends CliError {
  constructor() {
    super('not logged in: run `opengitcalendar login`')
    this.name = 'NotLoggedInError'
  }
}

/** Writes one JSON document to stdout. */
export function printJson(out: { write(chunk: string): unknown }, value: unknown): void {
  out.write(`${JSON.stringify(value, null, 2)}\n`)
}
