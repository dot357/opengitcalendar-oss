import { CliError } from '../errors.ts'

/**
 * Tokens live only in the OS keychain (spec 05, EGRESS-05): the session token
 * and one upload token per source. Never in config files, argv or logs.
 */
export interface SecretStore {
  get(account: string): Promise<string | undefined>
  set(account: string, secret: string): Promise<void>
  delete(account: string): Promise<void>
}

const ACCOUNT = /^[A-Za-z0-9:_-]{1,80}$/
/** Tokens we store are base64url or hex; anything else would not be safe on the `security -i` line. */
const SECRET = /^[A-Za-z0-9._~+/=-]{1,512}$/

export class KeychainError extends CliError {
  constructor(message: string) {
    super(message)
    this.name = 'KeychainError'
  }
}

export function check(account: string, secret?: string): void {
  if (!ACCOUNT.test(account)) throw new KeychainError('invalid keychain account name')
  if (secret !== undefined && !SECRET.test(secret)) throw new KeychainError('refusing to store a token with unexpected characters')
}
