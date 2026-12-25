import { serializeError, type SerializeOptions } from './error.ts'
import { jsonFormatter, type Formatter, type LogRecord } from './format.ts'
import { isEnabled, type LogLevel } from './level.ts'
import { redact } from './redact.ts'

export type Sink = (line: string) => void
export type Fields = Record<string, unknown>

export interface LoggerOptions {
  sink: Sink
  level?: LogLevel
  format?: Formatter
  /** Fields added to every record (service name, version). */
  base?: Fields
  /** Extra fields computed per record, e.g. trace_id/span_id from OpenTelemetry. */
  context?: () => Fields
  /** How errors passed as `err` are serialized. */
  errors?: SerializeOptions | ((err: unknown) => SerializeOptions)
  clock?: () => Date
}

export interface Logger {
  debug(msg: string, fields?: Fields): void
  info(msg: string, fields?: Fields): void
  warn(msg: string, fields?: Fields): void
  /** Logs a failure. Pass the caught value as `err`: it is serialized and redacted. */
  error(msg: string, fields?: Fields & { err?: unknown }): void
  child(fields: Fields): Logger
}

export function createLogger(options: LoggerOptions): Logger {
  const { sink, level = 'info', format = jsonFormatter, base = {}, context, errors = {}, clock = () => new Date() } = options

  const errorOptions = (err: unknown): SerializeOptions => (typeof errors === 'function' ? errors(err) : errors)

  const write = (lvl: LogLevel, msg: string, fields: Fields = {}): void => {
    if (!isEnabled(lvl, level)) return
    const { err, ...rest } = fields
    const record: LogRecord = {
      time: clock().toISOString(),
      level: lvl,
      msg,
      ...(redact({ ...base, ...context?.(), ...rest }) as Fields),
      ...(err === undefined ? {} : { err: serializeError(err, errorOptions(err)) }),
    }
    sink(format(record))
  }

  return {
    debug: (msg, fields) => write('debug', msg, fields),
    info: (msg, fields) => write('info', msg, fields),
    warn: (msg, fields) => write('warn', msg, fields),
    error: (msg, fields) => write('error', msg, fields),
    child: (fields) => createLogger({ ...options, base: { ...base, ...fields } }),
  }
}
