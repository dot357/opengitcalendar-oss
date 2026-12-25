import { randomBytes } from 'node:crypto'
import { mkdir, open, readFile, rename, rm, stat } from 'node:fs/promises'
import { dirname } from 'node:path'
import { CliError } from '../errors.ts'

/** Private dirs (0700) and files (0600): state is only for this user. */
export async function ensureDir(dir: string): Promise<void> {
  await mkdir(dir, { recursive: true, mode: 0o700 })
}

/** Write to a temp file, fsync, then rename: a crash never leaves half a file. */
export async function writeFileAtomic(path: string, data: string | Buffer): Promise<void> {
  await ensureDir(dirname(path))
  const tmp = `${path}.${randomBytes(6).toString('hex')}.tmp`
  const handle = await open(tmp, 'wx', 0o600)
  try {
    await handle.writeFile(data)
    await handle.sync()
  } finally {
    await handle.close()
  }
  try {
    await rename(tmp, path)
  } catch (error) {
    await rm(tmp, { force: true })
    throw error
  }
}

/** Reads a file, or returns undefined if it does not exist. */
export async function readIfExists(path: string): Promise<Buffer | undefined> {
  try {
    return await readFile(path)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
    throw error
  }
}

export class LockedError extends CliError {
  constructor() {
    super('another sync is running; try again in a few minutes')
    this.name = 'LockedError'
  }
}

/** A lock older than this is assumed to belong to a crashed run. */
export const STALE_LOCK_MS = 10 * 60_000

/**
 * Runs `fn` while holding an exclusive lock file, so a scheduled sync and a
 * manual one never write the ledger at the same time.
 */
export async function withLock<T>(path: string, fn: () => Promise<T>, now: () => number = Date.now): Promise<T> {
  await ensureDir(dirname(path))
  const acquire = async () => {
    const handle = await open(path, 'wx', 0o600)
    await handle.close()
  }
  try {
    await acquire()
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
    const info = await stat(path).catch(() => undefined)
    if (info !== undefined && now() - info.mtimeMs < STALE_LOCK_MS) throw new LockedError()
    await rm(path, { force: true })
    try {
      await acquire()
    } catch {
      throw new LockedError()
    }
  }
  try {
    return await fn()
  } finally {
    await rm(path, { force: true })
  }
}
