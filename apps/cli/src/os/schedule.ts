import { mkdir, rm, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { CliError } from '../errors.ts'
import type { Exec } from './exec.ts'
import { isWsl } from './keychain.ts'

/**
 * Daily `opengitcalendar sync --scheduled` with the OS scheduler: a crontab
 * line (Linux), a LaunchAgent (macOS) or a Task Scheduler task (Windows, and
 * WSL through wsl.exe, since cron there has no access to the Windows
 * Credential Manager that holds the tokens).
 * Builders are pure and tested; apply/remove run the OS tools through the
 * injected Exec (no shell, nothing secret involved).
 */
export interface ScheduleSpec {
  /** Absolute path of the node binary. */
  node: string
  /** Absolute path of the CLI entry script. */
  script: string
  hour: number
  minute: number
  /** Linux only: lets secret-tool reach the session keyring from cron. */
  uid?: number
}

export const MARK = '# opengitcalendar-sync (managed, remove with: opengitcalendar schedule remove)'
export const LAUNCHD_LABEL = 'com.opengitcalendar.sync'
export const WINDOWS_TASK = 'opengitcalendar-sync'

const args = (spec: ScheduleSpec) => [spec.node, spec.script, 'sync', '--scheduled']

/** POSIX single-quote for the crontab line (cron runs it with /bin/sh). */
export function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`
}

export function cronLine(spec: ScheduleSpec): string {
  // cron turns % into a newline even inside quotes.
  if (args(spec).some((a) => a.includes('%'))) throw new CliError('a path contains %, which cron cannot run; move the CLI or schedule `opengitcalendar sync` yourself')
  const env = spec.uid === undefined ? '' : `DBUS_SESSION_BUS_ADDRESS=unix:path=/run/user/${spec.uid}/bus `
  return `${spec.minute} ${spec.hour} * * * ${env}${args(spec).map(shellQuote).join(' ')} ${MARK}`
}

/** Replaces our line (if any) in an existing crontab, keeping every other line. */
export function withCronLine(existing: string, line: string | undefined): string {
  const kept = existing.split('\n').filter((l) => l !== '' && !l.includes(MARK))
  return `${[...kept, ...(line === undefined ? [] : [line])].join('\n')}\n`
}

const xml = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export function launchdPlist(spec: ScheduleSpec, path: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>${LAUNCHD_LABEL}</string>
  <key>ProgramArguments</key>
  <array>
${args(spec).map((a) => `    <string>${xml(a)}</string>`).join('\n')}
  </array>
  <key>EnvironmentVariables</key>
  <dict><key>PATH</key><string>${xml(path)}</string></dict>
  <key>StartCalendarInterval</key>
  <dict><key>Hour</key><integer>${spec.hour}</integer><key>Minute</key><integer>${spec.minute}</integer></dict>
</dict>
</plist>
`
}

export const launchdPlistPath = (home = homedir()): string => join(home, 'Library', 'LaunchAgents', `${LAUNCHD_LABEL}.plist`)

/** schtasks /TR is one string; each path is double-quoted (Windows paths cannot contain `"`). */
export function windowsTaskArgs(spec: ScheduleSpec): string[] {
  if (args(spec).some((a) => a.includes('"'))) throw new CliError('a path contains a double quote; cannot schedule it')
  const pad = (n: number) => String(n).padStart(2, '0')
  const run = `"${spec.node}" "${spec.script}" sync --scheduled`
  return ['/Create', '/F', '/SC', 'DAILY', '/TN', WINDOWS_TASK, '/ST', `${pad(spec.hour)}:${pad(spec.minute)}`, '/TR', run]
}

const DISTRO = /^[A-Za-z0-9._-]{1,64}$/

/**
 * WSL: a Windows task that starts the CLI inside the distro. A process that
 * wsl.exe starts has WSL interop, so the CLI reaches the Windows Credential
 * Manager like an interactive run does. `--exec` runs node without a shell.
 */
export function wslTaskArgs(spec: ScheduleSpec, distro: string): string[] {
  if (!DISTRO.test(distro)) throw new CliError('unexpected WSL distro name; schedule `opengitcalendar sync` yourself')
  if (args(spec).some((a) => a.includes('"'))) throw new CliError('a path contains a double quote; cannot schedule it')
  const pad = (n: number) => String(n).padStart(2, '0')
  const run = `wsl.exe -d ${distro} --exec "${spec.node}" "${spec.script}" sync --scheduled`
  return ['/Create', '/F', '/SC', 'DAILY', '/TN', WINDOWS_TASK, '/ST', `${pad(spec.hour)}:${pad(spec.minute)}`, '/TR', run]
}

export interface Scheduler {
  install(spec: ScheduleSpec): Promise<void>
  remove(): Promise<void>
  installed(): Promise<boolean>
}

async function must(exec: Exec, file: string, argv: string[], input?: string): Promise<string> {
  const result = await exec(file, argv, input === undefined ? {} : { input }).catch(() => {
    throw new CliError(`${file} is not available`)
  })
  if (result.code !== 0) throw new CliError(`${file} failed (code ${result.code})`)
  return result.stdout
}

export function cronScheduler(exec: Exec): Scheduler {
  const read = async () => {
    const result = await exec('crontab', ['-l']).catch(() => {
      throw new CliError('crontab is not available; install cron or run `opengitcalendar sync` from your own scheduler')
    })
    return result.code === 0 ? result.stdout : '' // exit 1: no crontab yet
  }
  return {
    async install(spec) {
      await must(exec, 'crontab', ['-'], withCronLine(await read(), cronLine(spec)))
    },
    async remove() {
      const current = await read()
      if (current.includes(MARK)) await must(exec, 'crontab', ['-'], withCronLine(current, undefined))
    },
    async installed() {
      return (await read()).includes(MARK)
    },
  }
}

export function launchdScheduler(exec: Exec, uid: number, home = homedir()): Scheduler {
  const plist = launchdPlistPath(home)
  const domain = `gui/${uid}`
  return {
    async install(spec) {
      await mkdir(dirname(plist), { recursive: true })
      await writeFile(plist, launchdPlist(spec, '/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin'), { mode: 0o644 })
      await exec('launchctl', ['bootout', `${domain}/${LAUNCHD_LABEL}`]).catch(() => undefined)
      await must(exec, 'launchctl', ['bootstrap', domain, plist])
    },
    async remove() {
      await exec('launchctl', ['bootout', `${domain}/${LAUNCHD_LABEL}`]).catch(() => undefined)
      await rm(plist, { force: true })
    },
    async installed() {
      const result = await exec('launchctl', ['print', `${domain}/${LAUNCHD_LABEL}`]).catch(() => ({ code: 1 }))
      return result.code === 0
    },
  }
}

export function windowsScheduler(exec: Exec): Scheduler {
  return {
    async install(spec) {
      await must(exec, 'schtasks.exe', windowsTaskArgs(spec))
    },
    async remove() {
      await exec('schtasks.exe', ['/Delete', '/F', '/TN', WINDOWS_TASK]).catch(() => undefined)
    },
    async installed() {
      const result = await exec('schtasks.exe', ['/Query', '/TN', WINDOWS_TASK]).catch(() => ({ code: 1 }))
      return result.code === 0
    },
  }
}

/** WSL: the Windows task above; a crontab line from an older version is removed on install. */
export function wslScheduler(exec: Exec, distro: string): Scheduler {
  const windows = windowsScheduler(exec)
  const cron = cronScheduler(exec)
  return {
    async install(spec) {
      await must(exec, 'schtasks.exe', wslTaskArgs(spec, distro))
      await cron.remove().catch(() => undefined)
    },
    async remove() {
      await windows.remove()
      await cron.remove().catch(() => undefined)
    },
    installed: () => windows.installed(),
  }
}

export function osScheduler(exec: Exec, platform: NodeJS.Platform = process.platform, env: NodeJS.ProcessEnv = process.env): Scheduler {
  if (platform === 'darwin') return launchdScheduler(exec, process.getuid?.() ?? 501)
  if (platform === 'win32') return windowsScheduler(exec)
  if (isWsl(platform, env)) return wslScheduler(exec, env.WSL_DISTRO_NAME ?? '')
  return cronScheduler(exec)
}
