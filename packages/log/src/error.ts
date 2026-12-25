import { redactString } from './redact.ts'

export interface SerializedError {
  name: string
  message?: string
  code?: string | number
  status?: number
  stack?: string
  cause?: SerializedError
}

export interface SerializeOptions {
  /** Include the message. Off for errors whose text may carry user data (CLI). */
  message?: boolean
  /** Include the stack trace. */
  stack?: boolean
}

const MAX_CAUSE_DEPTH = 3

function pick(err: object, key: string): unknown {
  return (err as Record<string, unknown>)[key]
}

/** Turns any thrown value into a plain, redacted object that is safe to log. */
export function serializeError(err: unknown, options: SerializeOptions = {}, depth = 0): SerializedError {
  const { message = true, stack = false } = options
  if (!(err instanceof Error)) {
    return message ? { name: 'NonError', message: redactString(String(err)) } : { name: 'NonError' }
  }
  const out: SerializedError = { name: err.name }
  if (message) out.message = redactString(err.message)
  const code = pick(err, 'code')
  if (typeof code === 'string' || typeof code === 'number') out.code = code
  const status = pick(err, 'status')
  if (typeof status === 'number') out.status = status
  if (stack && err.stack !== undefined) out.stack = redactString(err.stack)
  if (err.cause !== undefined && depth < MAX_CAUSE_DEPTH) out.cause = serializeError(err.cause, options, depth + 1)
  return out
}
