import { randomBytes } from 'node:crypto'
import { CliError } from '../errors.ts'
import { readIfExists, writeFileAtomic } from './files.ts'
import { saltPath } from './paths.ts'

export const SALT_BYTES = 32

/** The per-install fingerprint salt, created on first use. It never leaves the machine. */
export async function loadSalt(dir: string): Promise<Buffer> {
  const existing = await readIfExists(saltPath(dir))
  if (existing !== undefined) {
    // A new salt would make every stored fingerprint unmatchable and double count history.
    if (existing.length !== SALT_BYTES) throw new CliError('the local salt file is damaged; restore it or remove the state directory and sync again')
    return existing
  }
  const salt = randomBytes(SALT_BYTES)
  await writeFileAtomic(saltPath(dir), salt)
  return salt
}
