import { CliError } from '../errors.ts'

/** A git failure. Messages are ours and never include a path, ref, URL or git's own stderr. */
export class GitError extends CliError {
  constructor(message: string) {
    super(message)
    this.name = 'GitError'
  }
}
