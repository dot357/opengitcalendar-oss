import { CliError } from '../errors.ts'

/** Account API failure. Carries our own text and the HTTP status: never a body, header or token. */
export class ApiError extends CliError {
  readonly status: number

  constructor(status: number, what: string) {
    super(status > 0 ? `${what} (HTTP ${status})` : what)
    this.name = 'ApiError'
    this.status = status
  }
}
