import type { Logger } from '@opengitcalendar/log'
import type { Writer } from '../cli.ts'
import type { FetchLike } from '../net/uploader.ts'
import type { SecretStore } from '../os/keychain.ts'
import type { Scheduler } from '../os/schedule.ts'

/** Everything a command touches outside its own code, injectable for tests. */
export interface Deps {
  fetch: FetchLike
  /** Per-user state directory (config, ledger, salt). */
  stateDir: string
  secrets: SecretStore
  /** Opens a URL in the user's browser (login --open). */
  openUrl: (url: string) => Promise<void>
  scheduler: Scheduler
  /** node binary + CLI entry script, for the scheduled job. */
  entry: () => { node: string; script: string; uid?: number }
  /** Author emails from the user's local git config (`source add --git-email`). Never printed. */
  gitEmails: (repos: readonly string[]) => Promise<string[]>
  sleep: (ms: number) => Promise<void>
  /** Asks one question at the terminal (setup only). */
  prompt: (question: string) => Promise<string>
  now: () => Date
}

export interface CommandContext {
  out: Writer
  err: Writer
  log: Logger
  /** Arguments after the command name. */
  args: string[]
  env: NodeJS.ProcessEnv
  /** True when stdout is a terminal. Paths and emails print only then (D11). */
  isTTY: boolean
  deps: Deps
}

export type Command = (ctx: CommandContext) => Promise<number> | number
