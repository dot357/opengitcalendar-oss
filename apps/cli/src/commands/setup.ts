import { randomBytes } from 'node:crypto'
import { homedir } from 'node:os'
import { resolve } from 'node:path'
import { SESSION_ACCOUNT } from '../os/keychain.ts'
import { findRepos, skippedNote } from '../sync/find-repos.ts'
import { EXIT, UsageError, parse } from './args.ts'
import { sessionCoverage } from './coverage.ts'
import { login } from './login.ts'
import { profile } from './profile.ts'
import { schedule } from './schedule.ts'
import { source } from './source.ts'
import { sync } from './sync.ts'
import type { Command, CommandContext } from './types.ts'

const yes = (answer: string, byDefault: boolean) => (answer === '' ? byDefault : /^y(es)?$/i.test(answer))

/** Runs another command with these args, its output going to ours. */
const runCommand = (command: Command, ctx: CommandContext, args: string[]) => command({ ...ctx, args })

/**
 * One guided flow for a person at a terminal: log in, pick the email and the
 * repos, preview, upload, publish, schedule. Repos a verified GitHub or GitLab
 * sync already counts are never offered. Agents use the separate commands.
 */
export const setup: Command = async (ctx) => {
  parse(ctx.args, {}, 'opengitcalendar setup')
  if (!ctx.isTTY) throw new UsageError('setup asks questions, so it needs a terminal. Scripts and agents: use login, source add, discover and sync')
  const ask = ctx.deps.prompt
  const say = (text: string) => ctx.out.write(text)

  say('Open Git Calendar setup. Only dates and commit counts ever leave this computer.\n\n')
  if ((await ctx.deps.secrets.get(SESSION_ACCOUNT)) === undefined) {
    say('Step 1: log in.\n')
    await runCommand(login, ctx, [])
    say('\n')
  }

  let emails = await ctx.deps.gitEmails([])
  if (emails.length > 0) say(`Counting commits by ${emails.join(', ')} (from your git config).\n`)
  const more = await ask(emails.length > 0 ? 'Other emails you commit with (comma-separated, Enter for none): ' : 'The email your commits use (stays on this computer): ')
  emails = [...new Set([...emails, ...more.split(',').map((e) => e.trim().toLowerCase()).filter((e) => e.includes('@'))])]
  if (emails.length === 0) throw new UsageError('an email is needed to know which commits are yours')

  const folder = resolve((await ask(`Folder to scan for repos [${homedir()}]: `)) || homedir())
  say('Looking for repos...\n')
  const { groups, skipped } = await findRepos([folder], emails, await sessionCoverage(ctx), randomBytes(32))
  say(skippedNote(skipped))
  const withCommits = groups.filter((g) => (g.commits ?? 0) > 0)
  if (withCommits.length === 0) {
    say('No other repos with your commits here. Nothing to add.\n')
    return EXIT.ok
  }
  for (const g of withCommits) {
    const copies = g.paths.length > 1 ? `  (+${g.paths.length - 1} clone or worktree, counted once)` : ''
    say(`#${g.index}  ${g.paths[0] ?? ''}  ${g.commits ?? 0} commits${copies}\n`)
  }
  const picked = (await ask('Repos to count (e.g. 1,3) [all listed]: ')) || withCommits.map((g) => g.index).join(',')
  const numbers = picked.split(',').map((p) => Number(p.trim()))
  const chosen = withCommits.filter((g) => numbers.includes(g.index))
  if (chosen.length === 0) throw new UsageError('pick numbers from the list, e.g. 1,3')

  say('The source name is shown on your profile: no company, repo or email in it, please.\n')
  const label = (await ask('Name for this source [This computer]: ')) || 'This computer'
  const created = { id: '' }
  const capture = { write: (chunk: string) => { created.id = (JSON.parse(chunk) as { sourceId: string }).sourceId } }
  const repoArgs = chosen.flatMap((g) => g.paths).flatMap((p) => ['--repo', p])
  await runCommand(source, { ...ctx, out: capture }, ['add', '--label', label, ...emails.flatMap((e) => ['--email', e]), ...repoArgs, '--json'])

  say('\nWhat would be sent:\n')
  await runCommand(sync, ctx, ['--dry-run', '--source', created.id])
  if (!yes(await ask('Upload now? [Y/n] '), true)) {
    say(`Nothing sent. Later: \`opengitcalendar sync --source ${created.id}\`.\n`)
    return EXIT.ok
  }
  const sent = await runCommand(sync, ctx, ['--source', created.id])
  if (sent !== EXIT.ok) return sent

  say('\n')
  await runCommand(profile, ctx, [])
  if (yes(await ask('Make your profile and cards public? [y/N] '), false)) await runCommand(profile, ctx, ['--public'])

  if (ctx.deps.entry().script.includes('_npx')) {
    say('\nFor a daily background sync, install the CLI once (`npm install -g opengitcalendar`) and run `opengitcalendar schedule install`.\n')
  } else if (yes(await ask('Sync daily in the background? [Y/n] '), true)) {
    await runCommand(schedule, ctx, ['install'])
  }
  say('\nDone.\n')
  return EXIT.ok
}
