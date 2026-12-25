import { randomBytes } from 'node:crypto'
import { discoverRepos } from '../git/discover.ts'
import { loadConfig, saveConfig } from '../state/config.ts'
import { findRepos, skippedNote } from '../sync/find-repos.ts'
import { EXIT, UsageError, parse, printJson } from './args.ts'
import { NOT_LOGGED_IN_NOTE, sessionCoverage } from './coverage.ts'
import type { Command } from './types.ts'

const USAGE = 'opengitcalendar discover <dir> [<dir> ...] [--email <you@work> ... | --git-email] [--json] [--add-to <source id> --pick 1,3]'

/**
 * Finds repos under the given folders and counts your commits in each.
 * Clones and worktrees of one repo are one entry. Repos a verified GitHub or
 * GitLab sync already counts are left out (no double reporting). Paths print
 * only for a human at a terminal (D11); JSON and piped output use `#N`, and
 * `--add-to <id> --pick 1,3` adds by number, so an agent never sees a path.
 */
export const discover: Command = async (ctx) => {
  const { values, positionals } = parse(ctx.args, {
    email: { type: 'string', multiple: true },
    json: { type: 'boolean' },
    'add-to': { type: 'string' },
    pick: { type: 'string' },
    'git-email': { type: 'boolean' },
  }, USAGE)
  if (positionals.length === 0) throw new UsageError(`Usage: ${USAGE}`)
  const config = await loadConfig(ctx.deps.stateDir)
  const target = values['add-to'] === undefined ? undefined : config.sources.find((s) => s.sourceId === values['add-to'])
  if (values['add-to'] !== undefined && target === undefined) throw new UsageError('no such source; see `opengitcalendar source list`')
  if ((target === undefined) !== (values.pick === undefined)) throw new UsageError('--add-to and --pick go together')
  // --git-email: count with the author emails from the user's git config (global and each found
  // repo's own), never shown. Agents use this so nobody types an email into a chat.
  const emails = values.email ?? (values['git-email'] === true ? await ctx.deps.gitEmails(await discoverRepos(positionals)) : undefined) ?? target?.emails ?? []
  const coverage = await sessionCoverage(ctx)
  // A throwaway salt: discover only counts, it stores nothing.
  const { groups, skipped } = await findRepos(positionals, emails, coverage, randomBytes(32))
  const notes = skippedNote(skipped) + (coverage === undefined ? NOT_LOGGED_IN_NOTE : '')

  if (target !== undefined && values.pick !== undefined) {
    const picks = values.pick.split(',').map((p) => Number(p.trim()))
    if (picks.some((n) => !Number.isInteger(n) || n < 1 || n > groups.length)) throw new UsageError('--pick takes numbers from the discover list, e.g. 1,3')
    const before = target.repos.length
    // A project's clones and worktrees all go in; the scan counts each commit once.
    target.repos = [...new Set([...target.repos, ...picks.flatMap((n) => groups[n - 1]?.paths ?? [])])]
    await saveConfig(ctx.deps.stateDir, config)
    const added = target.repos.length - before
    if (values.json === true) printJson(ctx.out, { sourceId: target.sourceId, added, repos: target.repos.length })
    else ctx.out.write(`Added ${added} repos to ${target.sourceId} (${target.repos.length} in total).\n`)
    if (notes !== '') ctx.err.write(notes)
    return EXIT.ok
  }

  if (values.json === true) {
    printJson(ctx.out, groups.map(({ index, commits, paths }) => (paths.length > 1 ? { index, commits, copies: paths.length } : { index, commits })))
    if (notes !== '') ctx.err.write(notes)
    return EXIT.ok
  }
  const detailed = ctx.isTTY
  if (groups.length === 0) ctx.out.write('No git repos found.\n')
  for (const g of groups) {
    const count = g.commits === null ? (emails.length > 0 ? 'unreadable' : '') : `${g.commits} commits`
    const copies = g.paths.length > 1 ? `  (+${g.paths.length - 1} ${g.paths.length === 2 ? 'clone or worktree' : 'clones or worktrees'}, counted once)` : ''
    ctx.out.write(detailed ? `#${g.index}  ${g.paths[0] ?? ''}  ${count}${copies}\n` : `#${g.index}  ${count}${copies}\n`)
  }
  ctx.out.write(notes)
  if (emails.length === 0) ctx.out.write('Add --email <you@work> to count your commits per repo.\n')
  return EXIT.ok
}
