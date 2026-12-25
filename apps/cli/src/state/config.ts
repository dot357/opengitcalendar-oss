import { join } from 'node:path'
import { CliError } from '../errors.ts'
import { readIfExists, writeFileAtomic } from './files.ts'

/**
 * Local CLI config. It holds the source definitions (emails and repo paths are
 * private and stay here) but never a token: those live in the keychain.
 */
export interface SourceConfig {
  sourceId: string
  label: string
  kind: 'counts' | 'levels'
  emails: string[]
  repos: string[]
  /** ISO timestamp of the last successful upload, absent before the first one. */
  lastSync?: string
  /**
   * Repos left out at the last successful sync because a verified source
   * counts them. Only bookkeeping for the "newly left out" note: `repos` keeps
   * them, so they count again by themselves once that provider is unlinked.
   */
  leftOut?: string[]
  /** When the keychain's upload token expires (ISO); sync renews it in its last 30 days (OGC-17). */
  tokenExpiresAt?: string
}

export interface Config {
  version: 1
  /** Overrides the default API URL (OGC_API_URL still wins). */
  endpoint?: string
  sources: SourceConfig[]
}

export const configPath = (dir: string): string => join(dir, 'config.json')

export const emptyConfig = (): Config => ({ version: 1, sources: [] })

export class ConfigError extends CliError {
  constructor(message = 'the local config file is damaged; fix or remove config.json in the state directory') {
    super(message)
    this.name = 'ConfigError'
  }
}

const SOURCE_ID = /^[A-Za-z0-9_-]{1,64}$/
const strings = (value: unknown): value is string[] => Array.isArray(value) && value.every((item) => typeof item === 'string')

/** Strict parse: never silently drops sources (that would orphan keychain tokens and ledgers). */
export function parseConfig(text: string): Config {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    throw new ConfigError()
  }
  if (typeof data !== 'object' || data === null) throw new ConfigError()
  const raw = data as Record<string, unknown>
  if (raw.version !== 1 || !Array.isArray(raw.sources)) throw new ConfigError()
  if (raw.endpoint !== undefined && typeof raw.endpoint !== 'string') throw new ConfigError()
  const sources = raw.sources.map((entry: unknown): SourceConfig => {
    if (typeof entry !== 'object' || entry === null) throw new ConfigError()
    const s = entry as Record<string, unknown>
    if (typeof s.sourceId !== 'string' || !SOURCE_ID.test(s.sourceId)) throw new ConfigError()
    if (typeof s.label !== 'string' || (s.kind !== 'counts' && s.kind !== 'levels')) throw new ConfigError()
    if (!strings(s.emails) || !strings(s.repos)) throw new ConfigError()
    if (s.lastSync !== undefined && typeof s.lastSync !== 'string') throw new ConfigError()
    if (s.leftOut !== undefined && !strings(s.leftOut)) throw new ConfigError()
    if (s.tokenExpiresAt !== undefined && typeof s.tokenExpiresAt !== 'string') throw new ConfigError()
    const source: SourceConfig = { sourceId: s.sourceId, label: s.label, kind: s.kind, emails: s.emails, repos: s.repos }
    if (typeof s.lastSync === 'string') source.lastSync = s.lastSync
    if (strings(s.leftOut) && s.leftOut.length > 0) source.leftOut = s.leftOut
    if (typeof s.tokenExpiresAt === 'string') source.tokenExpiresAt = s.tokenExpiresAt
    return source
  })
  const config: Config = { version: 1, sources }
  if (typeof raw.endpoint === 'string') config.endpoint = raw.endpoint
  return config
}

export async function loadConfig(dir: string): Promise<Config> {
  const raw = await readIfExists(configPath(dir))
  return raw === undefined ? emptyConfig() : parseConfig(raw.toString('utf8'))
}

export async function saveConfig(dir: string, config: Config): Promise<void> {
  await writeFileAtomic(configPath(dir), `${JSON.stringify(config, null, 2)}\n`)
}

/** The hosted service (P7.7). OGC_API_URL or the config's endpoint override it, e.g. for a self-hosted API. */
export const DEFAULT_ENDPOINT = 'https://opengitcalendar.com'

export function resolveEndpoint(config: Config, env: NodeJS.ProcessEnv): URL {
  const value = env.OGC_API_URL ?? config.endpoint ?? DEFAULT_ENDPOINT
  try {
    return new URL(value)
  } catch {
    throw new CliError('OGC_API_URL is not a valid URL')
  }
}
