import { CliError } from '../errors.ts'

/** Upload failure. Carries the HTTP status only: never a body, URL path, header or token. */
export class UploadError extends CliError {
  readonly status: number

  constructor(status: number) {
    // 403 from the upload routes: the account is suspended (OGC-17). The body is never read.
    super(status === 403 ? 'upload refused (HTTP 403): the account is suspended; sign in on the website to see why' : `upload failed with HTTP ${status}`)
    this.name = 'UploadError'
    this.status = status
  }
}
