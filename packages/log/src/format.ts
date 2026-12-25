import type { LogLevel } from './level.ts'

export interface LogRecord {
  time: string
  level: LogLevel
  msg: string
  [field: string]: unknown
}

export type Formatter = (record: LogRecord) => string

/** One JSON object per line, for log collectors. */
export const jsonFormatter: Formatter = (record) => JSON.stringify(record)

/** Short human line for terminals: `error: upload failed (UploadError)`. */
export const prettyFormatter: Formatter = ({ level, msg, err }) => {
  const name = typeof err === 'object' && err !== null && 'name' in err ? ` (${String(err.name)})` : ''
  const detail = typeof err === 'object' && err !== null && 'message' in err ? `: ${String(err.message)}` : ''
  const stack = typeof err === 'object' && err !== null && 'stack' in err ? `\n${String(err.stack)}` : ''
  return `${level}: ${msg}${detail}${name}${stack}`
}
