import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import type { Exec } from '../../src/os/exec.ts'
import { MARK, cronLine, cronScheduler, launchdPlist, osScheduler, shellQuote, windowsTaskArgs, withCronLine, wslScheduler, wslTaskArgs } from '../../src/os/schedule.ts'
import { configPath } from '../../src/state/config.ts'
import { syncLogPath } from '../../src/state/log-file.ts'
import { cli, memorySecrets } from '../helpers.ts'
import { tempDir } from '../git/fixture.ts'

const spec = { node: '/usr/bin/node', script: "/home/o'neil/lib/opengitcalendar/dist/main.js", hour: 21, minute: 7, uid: 1000 }

test('cron line: quoted args, keyring bus for secret-tool, managed marker', () => {
  assert.equal(shellQuote("o'neil"), `'o'\\''neil'`)
  assert.equal(
    cronLine(spec),
    `7 21 * * * DBUS_SESSION_BUS_ADDRESS=unix:path=/run/user/1000/bus '/usr/bin/node' '/home/o'\\''neil/lib/opengitcalendar/dist/main.js' 'sync' '--scheduled' ${MARK}`,
  )
})

test('a % in a path is refused for cron', () => {
  assert.throws(() => cronLine({ ...spec, script: '/home/a%b/main.js' }), /%/)
})

test('crontab edits keep other lines and replace only ours', () => {
  const existing = `0 1 * * * backup\n5 5 * * * old ${MARK}\n`
  assert.equal(withCronLine(existing, 'NEW'), '0 1 * * * backup\nNEW\n')
  assert.equal(withCronLine(existing, undefined), '0 1 * * * backup\n')
})

test('cron scheduler reads, rewrites via stdin, and handles "no crontab"', async () => {
  let table = ''
  const calls: string[] = []
  const exec: Exec = async (file, args, options = {}) => {
    calls.push(`${file} ${args.join(' ')}`)
    if (args[0] === '-l') return table === '' ? { code: 1, stdout: '' } : { code: 0, stdout: table }
    table = options.input ?? ''
    return { code: 0, stdout: '' }
  }
  const cron = cronScheduler(exec)
  assert.equal(await cron.installed(), false)
  await cron.install(spec)
  assert.equal(await cron.installed(), true)
  assert.equal(table.split('\n').filter((l) => l.includes(MARK)).length, 1)
  await cron.install({ ...spec, hour: 3 })
  assert.equal(table.split('\n').filter((l) => l.includes(MARK)).length, 1)
  await cron.remove()
  assert.equal(await cron.installed(), false)
  assert.ok(calls.every((c) => c === 'crontab -l' || c === 'crontab -'))
})

test('launchd plist escapes XML and runs sync --scheduled', () => {
  const plist = launchdPlist({ ...spec, script: '/Users/a&b/main.js' }, '/usr/bin')
  assert.match(plist, /<string>\/Users\/a&amp;b\/main.js<\/string>/)
  assert.match(plist, /<string>--scheduled<\/string>/)
  assert.match(plist, /<key>Hour<\/key><integer>21<\/integer><key>Minute<\/key><integer>7<\/integer>/)
})

test('schtasks args quote each path; a quote in a path is refused', () => {
  const args = windowsTaskArgs({ ...spec, node: 'C:\\Program Files\\nodejs\\node.exe', script: 'C:\\Users\\me\\AppData\\Roaming\\npm\\main.js' })
  assert.deepEqual(args.slice(-4), ['/ST', '21:07', '/TR', '"C:\\Program Files\\nodejs\\node.exe" "C:\\Users\\me\\AppData\\Roaming\\npm\\main.js" sync --scheduled'])
  assert.throws(() => windowsTaskArgs({ ...spec, script: 'C:\\a"b' }))
})

test('WSL: a Windows task runs the CLI inside the distro with --exec; odd distro names are refused', () => {
  const args = wslTaskArgs({ ...spec, script: '/home/me/.npm/lib/main.js' }, 'Ubuntu-24.04')
  assert.deepEqual(args.slice(-4), ['/ST', '21:07', '/TR', 'wsl.exe -d Ubuntu-24.04 --exec "/usr/bin/node" "/home/me/.npm/lib/main.js" sync --scheduled'])
  assert.equal(args[args.indexOf('/TN') + 1], 'opengitcalendar-sync')
  for (const bad of ['Ubuntu & calc', 'a"b', '', 'x'.repeat(65)]) assert.throws(() => wslTaskArgs(spec, bad), /distro/, bad)
  assert.throws(() => wslTaskArgs({ ...spec, script: '/home/a"b/main.js' }, 'Ubuntu'), /double quote/)
})

test('WSL scheduler: schtasks.exe install, old crontab line removed, status from the task', async () => {
  let table = `0 1 * * * backup\n5 5 * * * old ${MARK}\n`
  let task = false
  const calls: string[] = []
  const exec: Exec = async (file, args, options = {}) => {
    calls.push(`${file} ${args[0]}`)
    if (file === 'crontab') {
      if (args[0] === '-l') return { code: 0, stdout: table }
      table = options.input ?? ''
      return { code: 0, stdout: '' }
    }
    if (args[0] === '/Create') task = true
    if (args[0] === '/Delete') task = false
    return { code: args[0] === '/Query' && !task ? 1 : 0, stdout: '' }
  }
  const wsl = wslScheduler(exec, 'Ubuntu')
  assert.equal(await wsl.installed(), false)
  await wsl.install(spec)
  assert.equal(await wsl.installed(), true)
  assert.equal(table, '0 1 * * * backup\n', 'the old cron line is gone, other lines stay')
  await wsl.remove()
  assert.equal(await wsl.installed(), false)
  assert.ok(calls.includes('schtasks.exe /Create'))
})

test('osScheduler picks the WSL scheduler only with WSL interop', async () => {
  const seen: string[] = []
  const exec: Exec = async (file) => {
    seen.push(file)
    return { code: 1, stdout: '' }
  }
  await osScheduler(exec, 'linux', { WSL_DISTRO_NAME: 'Ubuntu', WSL_INTEROP: '/run/WSL/1_interop' }).installed()
  await osScheduler(exec, 'linux', {}).installed()
  assert.deepEqual(seen, ['schtasks.exe', 'crontab'])
})

test('schedule install keeps OGC_API_URL in config, refuses npx, and status hides the log path when piped', async (t) => {
  const dir = tempDir()
  t.after(dir.cleanup)
  const installs: { hour: number; minute: number }[] = []
  const scheduler = { install: async (s: { hour: number; minute: number }) => void installs.push(s), remove: async () => undefined, installed: async () => true }
  const deps = { stateDir: dir.path, secrets: memorySecrets(), scheduler }
  const ok = await cli(['schedule', 'install', '--hour', '9'], deps)
  assert.equal(ok.code, 0, ok.stderr)
  assert.equal(installs[0]?.hour, 9)
  const minute = installs[0]?.minute ?? -1
  assert.ok(minute >= 0 && minute < 60)
  assert.equal(JSON.parse(readFileSync(configPath(dir.path), 'utf8')).endpoint, 'https://api.example.test/')

  assert.equal((await cli(['schedule', 'install', '--hour', '24'], deps)).code, 2)
  const npx = await cli(['schedule', 'install'], { ...deps, entry: () => ({ node: '/n', script: '/home/x/.npm/_npx/abc/node_modules/opengitcalendar/dist/main.js' }) })
  assert.equal(npx.code, 1)
  assert.match(npx.stderr, /npm install -g/)

  const piped = await cli(['schedule', 'status'], deps)
  assert.ok(!piped.stdout.includes(dir.path))
  assert.deepEqual(JSON.parse((await cli(['schedule', 'status', '--json'], deps)).stdout), { installed: true })
})

test('sync --scheduled writes to sync.log, not the terminal', async (t) => {
  const dir = tempDir()
  t.after(dir.cleanup)
  const result = await cli(['sync', '--scheduled'], { stateDir: dir.path, secrets: memorySecrets() })
  assert.equal(result.code, 0)
  assert.equal(result.stdout + result.stderr, '')
  assert.match(readFileSync(syncLogPath(dir.path), 'utf8'), /^\d{4}-\d{2}-\d{2}T[\d:.]+Z No sources yet/)
})
