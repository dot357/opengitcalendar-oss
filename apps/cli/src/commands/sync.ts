import type { Payload } from '@opengitcalendar/types'
import { CliError } from '../errors.ts'
import { coverage, issueUploadToken, rotateUploadToken } from '../net/api.ts'
import { ApiError } from '../net/api-error.ts'
import { upload } from '../net/uploader.ts'
import { SESSION_ACCOUNT, uploadAccount } from '../os/keychain.ts'
import { loadConfig, resolveEndpoint, saveConfig, type SourceConfig } from '../state/config.ts'
import { withLock } from '../state/files.ts'
import { type Ledger, loadLedger, saveLedger } from '../state/ledger.ts'
import { lockPath } from '../state/paths.ts'
import { loadSalt } from '../state/salt.ts'
import { buildPayload, localDate } from '../sync/payload.ts'
import { coverageFor, type CoveredBy, type PartlyCounted, partlyNote, skippedNote } from '../sync/find-repos.ts'
import { scanSource } from '../sync/scan-source.ts'
import { EXIT, UsageError, parse, printJson } from './args.ts'
import type { Command, CommandContext } from './types.ts'

const USAGE = 'opengitcalendar sync [--dry-run] [--json] [--source <id>] [--scheduled]'

interface Outcome {
  sourceId: string
  status: 'sent' | 'dry-run' | 'incomplete' | 'failed'
  /** Days in the payload (sent or would be sent). */
  days: number
  /** Commits counted in the payload. */
  commits: number
  /** 1-based indexes of repos that could not be read (never paths). */
  failedRepos?: number[]
  /** Repos left out because a verified source already counts them (no double reporting). */
  skipped?: { provider: CoveredBy; projects: number }[]
  /** Repos of which only commits after a day count: a locked source holds the rest (OGC-31). */
  partly?: PartlyCounted[]
  /** A repo is left out that earlier syncs counted: its old days stay on the server. */
  newlyLeftOut?: boolean
  error?: string
}

/**
 * Scan → ledger → one payload per source → upload. `--dry-run` only prints
 * and changes nothing; with `--json` it prints exactly the payloads that would
 * be sent (PRIVACY.md).
 */
export const sync: Command = async (ctx) => {
  const { values } = parse(ctx.args, { 'dry-run': { type: 'boolean' }, json: { type: 'boolean' }, source: { type: 'string' }, scheduled: { type: 'boolean' } }, USAGE)
  const dryRun = values['dry-run'] === true
  const config = await loadConfig(ctx.deps.stateDir)
  const sources = values.source === undefined ? config.sources : config.sources.filter((s) => s.sourceId === values.source)
  if (values.source !== undefined && sources.length === 0) throw new UsageError('no such source; see `opengitcalendar source list`')
  if (sources.length === 0) {
    if (values.json === true) printJson(ctx.out, [])
    else ctx.out.write('No sources yet. Add one with `opengitcalendar source add`.\n')
    return EXIT.ok
  }

  const today = localDate(ctx.deps.now())
  const run = async () => {
    const salt = await loadSalt(ctx.deps.stateDir)
    const outcomes: Outcome[] = []
    const payloads: Payload[] = []
    const endpoint = resolveEndpoint(config, ctx.env)
    for (const source of sources) {
      const stored = await uploadToken(ctx, source, config.sources.length)
      let token = stored?.token
      if (token === undefined) {
        outcomes.push({ sourceId: source.sourceId, days: 0, commits: 0, status: 'failed', error: 'no upload token for this source in the keychain; remove and add it again' })
        continue
      }
      // Every sync asks which hosts the owner's verified sources count, and never
      // counts those repos: the same commits would be reported twice.
      // Decided again on every sync and never written into `repos`: unlinking
      // the provider later brings those repos back without any action.
      let kept: string[]
      const leftOut: string[] = []
      const skippedBy = new Map<CoveredBy, number>()
      const after = new Map<string, string>()
      const partlyBy = new Map<CoveredBy, PartlyCounted>()
      const lockedLedgers: Ledger[] = []
      try {
        let covered
        try {
          covered = await coverage({ endpoint, fetch: ctx.deps.fetch }, { upload: token })
        } catch (error) {
          // 401: the token expired (90 days without a sync) or was revoked. With a login, get a new one and go on.
          if (!(error instanceof ApiError && error.status === 401) || stored?.fromEnv === true) throw error
          // A dry run changes nothing: no new token, no config write.
          if (dryRun) throw new CliError('the upload token expired or was revoked: run `opengitcalendar sync` without --dry-run to renew it')
          token = await replaceWithLogin(ctx, endpoint, source)
          await saveConfig(ctx.deps.stateDir, config)
          covered = await coverage({ endpoint, fetch: ctx.deps.fetch }, { upload: token })
        }
        kept = []
        for (const repo of source.repos) {
          const found = await coverageFor(repo, covered)
          if (found === undefined) {
            kept.push(repo)
          } else if (found.until !== undefined) {
            kept.push(repo)
            after.set(repo, found.until)
            partlyBy.set(found.provider, { provider: found.provider, until: found.until, projects: (partlyBy.get(found.provider)?.projects ?? 0) + 1 })
          } else {
            leftOut.push(repo)
            skippedBy.set(found.provider, (skippedBy.get(found.provider) ?? 0) + 1)
          }
        }
        // Commits this machine sent for a source that is locked now are on the calendar already.
        for (const id of covered.locked ?? []) if (id !== source.sourceId) lockedLedgers.push(await loadLedger(ctx.deps.stateDir, id))
      } catch (error) {
        outcomes.push({ sourceId: source.sourceId, days: 0, commits: 0, status: 'failed', error: error instanceof CliError ? error.message : 'could not check coverage' })
        continue
      }
      const skipped = [...skippedBy].map(([provider, projects]) => ({ provider, projects }))
      const before = new Set(source.leftOut ?? [])
      const newly = source.lastSync !== undefined && leftOut.some((repo) => !before.has(repo))
      const extra = { ...(skipped.length > 0 ? { skipped, ...(newly ? { newlyLeftOut: true } : {}) } : {}), ...(partlyBy.size > 0 ? { partly: [...partlyBy.values()] } : {}) }
      const scan = await scanSource({ ...source, repos: kept }, await loadLedger(ctx.deps.stateDir, source.sourceId), salt, today, { after, lockedLedgers })
      const payload = buildPayload({ sourceId: source.sourceId, kind: source.kind, counts: scan.counts, today, firstSync: source.lastSync === undefined })
      const base = { sourceId: source.sourceId, days: payload.days.length, commits: source.kind === 'counts' ? payload.days.reduce((n, d) => n + d.value, 0) : 0, ...extra }
      if (scan.failedRepos.length > 0) {
        outcomes.push({ ...base, status: 'incomplete', failedRepos: scan.failedRepos })
        continue
      }
      if (dryRun) {
        payloads.push(payload)
        outcomes.push({ ...base, status: 'dry-run' })
        continue
      }
      await saveLedger(ctx.deps.stateDir, source.sourceId, scan.ledger)
      try {
        await upload({ endpoint, token }, payload, ctx.deps.fetch)
        source.lastSync = ctx.deps.now().toISOString()
        if (leftOut.length > 0) source.leftOut = leftOut
        else delete source.leftOut
        await saveConfig(ctx.deps.stateDir, config)
        outcomes.push({ ...base, status: 'sent' })
        if (stored?.fromEnv !== true) await renewIfDue(ctx, endpoint, source, token, () => saveConfig(ctx.deps.stateDir, config))
      } catch (error) {
        outcomes.push({ ...base, status: 'failed', error: error instanceof CliError ? error.message : 'upload failed' })
      }
    }
    return { outcomes, payloads }
  }
  const { outcomes, payloads } = dryRun ? await run() : await withLock(lockPath(ctx.deps.stateDir), run)

  if (values.json === true) printJson(ctx.out, dryRun ? payloads : outcomes)
  else for (const o of outcomes) ctx.out.write(`${describe(o, sources)}\n`)
  if (dryRun && values.json !== true) ctx.out.write('Dry run: no calendar data was sent (it only asked which repos the server already counts). Add --json to see the exact payloads.\n')

  if (outcomes.some((o) => o.status === 'failed')) return EXIT.failed
  if (outcomes.some((o) => o.status === 'incomplete')) return EXIT.incomplete
  return EXIT.ok
}

async function uploadToken(ctx: CommandContext, source: SourceConfig, sourceCount: number): Promise<{ token: string; fromEnv: boolean } | undefined> {
  // OGC_UPLOAD_TOKEN is for one-source, CI-style use; it is read but never stored or renewed (EGRESS-05).
  const envToken = sourceCount === 1 ? ctx.env.OGC_UPLOAD_TOKEN : undefined
  if (envToken !== undefined) return { token: envToken, fromEnv: true }
  const token = await ctx.deps.secrets.get(uploadAccount(source.sourceId))
  return token === undefined ? undefined : { token, fromEnv: false }
}

const DAY_MS = 86_400_000
/** Ask the server to renew this close to expiry; it renews only in the last 30 days (OGC-17). */
const RENEW_WITHIN_MS = 30 * DAY_MS

/**
 * After a good upload: in the token's last 30 days (or when its expiry is not
 * known yet), ask for a new one and store it. Best effort: the old token keeps
 * working 7 more days, and the next sync tries again.
 */
async function renewIfDue(ctx: CommandContext, endpoint: URL, source: SourceConfig, token: string, save: () => Promise<void>): Promise<void> {
  const expires = source.tokenExpiresAt === undefined ? Number.NaN : Date.parse(source.tokenExpiresAt)
  if (!Number.isNaN(expires) && expires - ctx.deps.now().getTime() > RENEW_WITHIN_MS) return
  try {
    const result = await rotateUploadToken({ endpoint, fetch: ctx.deps.fetch }, token)
    if (result.rotated) await ctx.deps.secrets.set(uploadAccount(source.sourceId), result.uploadToken)
    if (result.expiresAt !== undefined) source.tokenExpiresAt = result.expiresAt
    await save()
  } catch {
    if (!Number.isNaN(expires) && expires - ctx.deps.now().getTime() < 7 * DAY_MS) {
      ctx.err.write(`${source.label}: the upload token expires ${new Date(expires).toISOString().slice(0, 10)} and could not be renewed; the next sync tries again\n`)
    }
  }
}

/** The stored token was refused: issue a new one with the login session, or explain how. */
async function replaceWithLogin(ctx: CommandContext, endpoint: URL, source: SourceConfig): Promise<string> {
  const session = await ctx.deps.secrets.get(SESSION_ACCOUNT)
  const expired = new CliError('the upload token expired or was revoked: run `opengitcalendar login`, then sync again')
  if (session === undefined) throw expired
  let issued
  try {
    issued = await issueUploadToken({ endpoint, fetch: ctx.deps.fetch }, session, source.sourceId)
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) throw expired
    throw error
  }
  await ctx.deps.secrets.set(uploadAccount(source.sourceId), issued.uploadToken)
  if (issued.expiresAt !== undefined) source.tokenExpiresAt = issued.expiresAt
  return issued.uploadToken
}

function describe(o: Outcome, sources: SourceConfig[]): string {
  const label = sources.find((s) => s.sourceId === o.sourceId)?.label ?? o.sourceId
  const head = `${label} (${o.sourceId}):`
  const notes = o.skipped === undefined ? '' : `\n  ${skippedNote(o.skipped).trim()}${o.newlyLeftOut === true ? `\n  Days sent before stay on the server; for a clean history run \`opengitcalendar source remove ${o.sourceId} --delete-history\` and add the source again.` : ''}`
  const partly = o.partly === undefined ? '' : `\n  ${partlyNote(o.partly).trim().replaceAll('\n', '\n  ')}`
  return `${line(o, head)}${notes}${partly}`
}

function line(o: Outcome, head: string): string {
  switch (o.status) {
    case 'sent':
      return `${head} sent ${o.days} days.`
    case 'dry-run':
      return `${head} would send ${o.days} days${o.commits > 0 ? ` (${o.commits} commits)` : ''}.`
    case 'incomplete':
      return `${head} not sent: repo ${o.failedRepos?.map((i) => `#${i}`).join(', ')} could not be read (moved or deleted? see \`source list\`).`
    case 'failed':
      return `${head} failed: ${o.error ?? 'upload failed'}.`
  }
}
