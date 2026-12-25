import { createRequire } from 'node:module'
import type { Command } from './types.ts'

const pkg = createRequire(import.meta.url)('../../package.json') as { version: string }

export const version: Command = ({ out }) => {
  out.write(`opengitcalendar ${pkg.version}\n`)
  return 0
}
