import { rm, stat } from 'node:fs/promises'
import { resolve } from 'node:path'
import { SourceId, SourceLabel } from '@opengitcalendar/types'
import { createSource, deleteSource, lockSource } from '../net/api.ts'
import { SESSION_ACCOUNT, uploadAccount } from '../os/keychain.ts'
import { loadConfig, resolveEndpoint, saveConfig, type Config, type SourceConfig } from '../state/config.ts'
import { ledgerPath } from '../state/paths.ts'
import { coveredBy, type CoveredBy, skippedNote } from '../sync/find-repos.ts'
import { sessionCoverage } from './coverage.ts'
import { EXIT, NotLoggedInError, UsageError, parse, printJson } from './args.ts'
import type { Command, CommandContext } from './types.ts'

const USAGE = [
  'opengitcalendar source add --label <name> (--email <you@work> [--email ...] | --git-email) [--repo <dir> ...] [--levels] [--json]',
  'opengitcalendar source list [--json]',
  'opengitcalendar source remove <id> [--delete-history]',
  'opengitcalendar source repos <id> add|remove <dir> [<dir> ...]',
  'opengitcalendar source emails <id> add|remove <email> [<email> ...]',
].join('\n  ')

const EMAIL = /^[^\s@]+@[^\s@]+$/

export const source: Command = async (ctx) => {
  const [sub, ...rest] = ctx.args
  const sub2 = { ...ctx, args: rest }
  switch (sub) {
    case 'add':
      return add(sub2)
    case 'list':
      return list(sub2)
    case 'remove':
      return remove(sub2)
    case 'repos':
      return editList(sub2, 'repos')
    case 'emails':
      return editList(sub2, 'emails')
    default:
      throw new UsageError(`Usage:\n  ${USAGE}`)
  }
}

async function session(ctx: CommandContext): Promise<string> {
  const token = await ctx.deps.secrets.get(SESSION_ACCOUNT)
  if (token === undefined) throw new NotLoggedInError()
  return token
}

function findSource(config: Config, id: string | undefined): SourceConfig {
  const found = config.sources.find((s) => s.sourceId === id)
  if (found === undefined) throw new UsageError('no such source; see `opengitcalendar source list`')
  return found
}

function checkEmails(emails: string[]): string[] {
  if (!emails.every((email) => EMAIL.test(email))) throw new UsageError('every --email must look like name@host')
  return [...new Set(emails.map((email) => email.trim().toLowerCase()))]
}

async function checkRepos(dirs: string[]): Promise<string[]> {
  const resolved = dirs.map((dir) => resolve(dir))
  for (const [index, dir] of resolved.entries()) {
    const info = await stat(dir).catch(() => undefined)
    if (info?.isDirectory() !== true) throw new UsageError(`repo ${index + 1} is not a directory`)
  }
  return [...new Set(resolved)]
}

/** Labels are sent to the server and may be shown publicly (opt-in), so warn when one looks like a path or URL. */
export function labelLooksPrivate(label: string): boolean {
  return /[\\/]|:\/\/|\.git\b|@/.test(label)
}

async function add(ctx: CommandContext): Promise<number> {
  const { values, positionals } = parse(ctx.args, {
    label: { type: 'string' },
    email: { type: 'string', multiple: true },
    repo: { type: 'string', multiple: true },
    levels: { type: 'boolean' },
    'git-email': { type: 'boolean' },
    json: { type: 'boolean' },
  }, USAGE)
  // `--git-email you@x` used to drop the address silently. The value is never echoed (it could be anything).
  if (positionals.length > 0) {
    throw new UsageError(
      values['git-email'] === true
        ? '--git-email takes no value: it reads your git config. To give an address, use --email <address>'
        : `unexpected argument. Usage: ${USAGE}`,
    )
  }
  const label = SourceLabel.safeParse(values.label ?? '')
  if (!label.success) throw new UsageError('--label is required, 1 to 60 characters')
  const asked = await checkRepos(values.repo ?? [])
  // --git-email reads the author email from local git config, so an agent can
  // set up a source without the user typing their email into a chat.
  const emails = checkEmails([...(values.email ?? []), ...(values['git-email'] === true ? await ctx.deps.gitEmails(asked) : [])])
  if (emails.length === 0) {
    throw new UsageError(
      values['git-email'] === true
        ? 'no user.email in your git config; set it with `git config --global user.email`, or pass --email in your own terminal'
        : 'give at least one --email (the author email of your commits), or --git-email',
    )
  }
  if (labelLooksPrivate(label.data)) {
    ctx.err.write('warning: the label is sent to the server; it looks like it may contain a path, URL or email\n')
  }

  const config = await loadConfig(ctx.deps.stateDir)
  const api = { endpoint: resolveEndpoint(config, ctx.env), fetch: ctx.deps.fetch }
  const token = await session(ctx)
  const covered = asked.length > 0 ? await sessionCoverage(ctx) : undefined
  const repos: string[] = []
  const skippedBy = new Map<CoveredBy, number>()
  for (const repo of asked) {
    const provider = await coveredBy(repo, covered)
    if (provider === undefined) repos.push(repo)
    else skippedBy.set(provider, (skippedBy.get(provider) ?? 0) + 1)
  }
  ctx.err.write(skippedNote([...skippedBy].map(([provider, projects]) => ({ provider, projects }))))
  const kind = values.levels === true ? 'levels' : 'counts'
  const created = await createSource(api, token, { label: label.data, kind })
  try {
    await ctx.deps.secrets.set(uploadAccount(created.sourceId), created.uploadToken)
  } catch (error) {
    // Without a stored token the source is useless: remove it again rather than leave an orphan.
    await deleteSource(api, token, created.sourceId).catch(() => undefined)
    throw error
  }
  config.sources.push({ sourceId: created.sourceId, label: label.data, kind, emails, repos, ...(created.uploadTokenExpiresAt === undefined ? {} : { tokenExpiresAt: created.uploadTokenExpiresAt }) })
  await saveConfig(ctx.deps.stateDir, config)
  if (values.json === true) printJson(ctx.out, { sourceId: created.sourceId, label: label.data, kind, repos: repos.length, emails: emails.length })
  else ctx.out.write(`Added source ${created.sourceId} (${repos.length} repos). Run \`opengitcalendar sync --dry-run\` to see what would be sent.\n`)
  return EXIT.ok
}

async function list(ctx: CommandContext): Promise<number> {
  const { values } = parse(ctx.args, { json: { type: 'boolean' } }, USAGE)
  const config = await loadConfig(ctx.deps.stateDir)
  // Paths and emails only for a human at a terminal (D11); JSON and pipes get counts.
  const detailed = ctx.isTTY && values.json !== true
  if (values.json === true || !detailed) {
    const rows = config.sources.map((s) => ({ sourceId: s.sourceId, label: s.label, kind: s.kind, repos: s.repos.length, emails: s.emails.length, lastSync: s.lastSync ?? null }))
    if (values.json === true) printJson(ctx.out, rows)
    else for (const r of rows) ctx.out.write(`${r.sourceId}  ${r.label}  ${r.kind}  ${r.repos} repos  ${r.emails} emails  last sync ${r.lastSync ?? 'never'}\n`)
    return EXIT.ok
  }
  if (config.sources.length === 0) ctx.out.write('No sources yet. Add one with `opengitcalendar source add`.\n')
  for (const s of config.sources) {
    ctx.out.write(`${s.sourceId}  ${s.label}  (${s.kind}, last sync ${s.lastSync ?? 'never'})\n`)
    for (const email of s.emails) ctx.out.write(`  email ${email}\n`)
    for (const [i, repo] of s.repos.entries()) ctx.out.write(`  #${i + 1} ${repo}\n`)
  }
  return EXIT.ok
}

/**
 * Stops counting a source here. Its days stay on the calendar, locked, unless
 * `--delete-history` asks to erase them; that also works on a source removed
 * earlier. The ledger of a locked source stays on this machine: it is how a new
 * source with the same repos knows which commits are already counted.
 */
async function remove(ctx: CommandContext): Promise<number> {
  const { values, positionals } = parse(ctx.args, { 'delete-history': { type: 'boolean' } }, USAGE)
  const config = await loadConfig(ctx.deps.stateDir)
  const erase = values['delete-history'] === true
  const sourceId = erase && (await removedEarlier(ctx, positionals[0])) ? (positionals[0] as string) : findSource(config, positionals[0]).sourceId
  const api = { endpoint: resolveEndpoint(config, ctx.env), fetch: ctx.deps.fetch }
  const token = await session(ctx)
  let locked = false
  if (erase) await deleteSource(api, token, sourceId)
  else locked = (await lockSource(api, token, sourceId)).locked
  await ctx.deps.secrets.delete(uploadAccount(sourceId))
  if (!locked) await rm(ledgerPath(ctx.deps.stateDir, sourceId), { force: true })
  config.sources = config.sources.filter((s) => s.sourceId !== sourceId)
  await saveConfig(ctx.deps.stateDir, config)
  if (erase) ctx.out.write(`Removed source ${sourceId} and deleted its history from your calendar.\n`)
  else if (locked) ctx.out.write(`Removed source ${sourceId}. Its history stays on your calendar, locked. To delete that too: \`opengitcalendar source remove ${sourceId} --delete-history\`\n`)
  else ctx.out.write(`Removed source ${sourceId}. It had no history on the server.\n`)
  return EXIT.ok
}

/** A source removed on this machine before: gone from the config, its ledger kept. */
async function removedEarlier(ctx: CommandContext, id: string | undefined): Promise<boolean> {
  if (!SourceId.safeParse(id).success) return false
  return (await stat(ledgerPath(ctx.deps.stateDir, id as string)).catch(() => undefined)) !== undefined
}

async function editList(ctx: CommandContext, field: 'repos' | 'emails'): Promise<number> {
  const { positionals } = parse(ctx.args, {}, USAGE)
  const [id, action, ...items] = positionals
  if ((action !== 'add' && action !== 'remove') || items.length === 0) throw new UsageError(`Usage:\n  ${USAGE}`)
  const config = await loadConfig(ctx.deps.stateDir)
  const found = findSource(config, id)
  const clean = field === 'repos' ? (action === 'add' ? await checkRepos(items) : items.map((dir) => resolve(dir))) : checkEmails(items)
  found[field] = action === 'add' ? [...new Set([...found[field], ...clean])] : found[field].filter((item) => !clean.includes(item))
  if (field === 'emails' && found.emails.length === 0) throw new UsageError('a source needs at least one email')
  await saveConfig(ctx.deps.stateDir, config)
  ctx.out.write(`Source ${found.sourceId} now has ${found[field].length} ${field}.\n`)
  return EXIT.ok
}
