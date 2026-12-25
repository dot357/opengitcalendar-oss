import { realpathSync } from 'node:fs'
import { setTimeout as delay } from 'node:timers/promises'
import { commands } from './commands/index.ts'
import { usage } from './commands/help.ts'
import { EXIT, NotLoggedInError, UsageError } from './commands/args.ts'
import type { Deps } from './commands/types.ts'
import { createCliLogger } from './log/logger.ts'
import { netFetch } from './net/fetch.ts'
import { osSecretStore } from './os/keychain.ts'
import { exec } from './os/exec.ts'
import { gitAuthorEmails } from './git/identity.ts'
import { openUrl } from './os/open-url.ts'
import { terminalPrompt } from './os/prompt.ts'
import { osScheduler } from './os/schedule.ts'
import { logFileWriter } from './state/log-file.ts'
import { stateDir } from './state/paths.ts'

export interface Writer {
  write(chunk: string): unknown
}

export interface RunOptions {
  env?: NodeJS.ProcessEnv
  isTTY?: boolean
  deps?: Partial<Deps>
}

export function defaultDeps(env: NodeJS.ProcessEnv): Deps {
  const dir = stateDir(env)
  return {
    fetch: netFetch,
    stateDir: dir,
    secrets: osSecretStore(),
    openUrl: (url) => openUrl(url),
    scheduler: osScheduler(exec),
    entry: () => {
      const uid = process.platform === 'linux' ? process.getuid?.() : undefined
      return { node: process.execPath, script: realpathSync(process.argv[1] ?? ''), ...(uid === undefined ? {} : { uid }) }
    },
    gitEmails: (repos) => gitAuthorEmails(repos),
    sleep: (ms) => delay(ms),
    prompt: (question) => terminalPrompt(question),
    now: () => new Date(),
  }
}

/** Parses argv, dispatches to one command, returns the exit code. Never throws. */
export async function run(argv: string[], out: Writer, err: Writer, options: RunOptions = {}): Promise<number> {
  const env = options.env ?? {}
  // A scheduled sync has no terminal: its output and errors go to sync.log in the state folder.
  if (argv[0] === 'sync' && argv.includes('--scheduled')) {
    const file = logFileWriter(options.deps?.stateDir ?? stateDir(env))
    out = file
    err = file
    options = { ...options, isTTY: false }
  }
  const log = createCliLogger(err, env)
  try {
    const first = argv[0]
    const name = first === '--version' || first === '-v' ? 'version' : first === '--help' || first === '-h' ? 'help' : first
    const command = name === undefined ? undefined : commands[name]
    if (command === undefined) {
      // Never echo the unknown argument back: it could be a token pasted by mistake.
      err.write(usage())
      return name === undefined ? EXIT.ok : EXIT.usage
    }
    const deps = { ...defaultDeps(env), ...options.deps }
    return await command({ out, err, log, args: argv.slice(1), env, isTTY: options.isTTY ?? false, deps })
  } catch (error) {
    if (error instanceof UsageError) {
      err.write(`${error.message}\n`)
      return EXIT.usage
    }
    log.error('command failed', { err: error })
    return error instanceof NotLoggedInError ? EXIT.notLoggedIn : EXIT.failed
  }
}
