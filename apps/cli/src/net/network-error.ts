import { CliError } from '../errors.ts'

/**
 * The server could not be reached at all (DNS, refused, reset, TLS). Names our
 * own server's host and a system error code, never anything else.
 */
export class NetworkError extends CliError {
  constructor(endpoint: URL, error: unknown) {
    const cause = (error as { cause?: { code?: unknown } } | undefined)?.cause
    const code = typeof cause?.code === 'string' && /^[A-Z0-9_]{2,40}$/.test(cause.code) ? cause.code : undefined
    super(`could not reach ${endpoint.host}${code === undefined ? '' : ` (${code})`}; check your connection and try again`)
    this.name = 'NetworkError'
  }
}
