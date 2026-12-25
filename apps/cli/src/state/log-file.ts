import { appendFileSync, mkdirSync, renameSync, statSync } from 'node:fs'
import { join } from 'node:path'
import type { Writer } from '../cli.ts'

export const LOG_MAX_BYTES = 1024 * 1024

export const syncLogPath = (dir: string): string => join(dir, 'sync.log')

/**
 * Where a scheduled sync writes its output: a local file, rotated once at
 * 1 MB (sync.log → sync.log.1). It gets exactly what a terminal would (no
 * paths, no tokens: the same EGRESS-04 rules) and never leaves the machine.
 */
export function logFileWriter(dir: string, now: () => Date = () => new Date()): Writer {
  const path = syncLogPath(dir)
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  try {
    if (statSync(path).size > LOG_MAX_BYTES) renameSync(path, `${path}.1`)
  } catch {
    // no log yet
  }
  return {
    write(chunk: string) {
      const stamp = now().toISOString()
      const lines = chunk.replace(/\n$/, '').split('\n').map((line) => `${stamp} ${line}\n`)
      appendFileSync(path, lines.join(''), { mode: 0o600 })
    },
  }
}
