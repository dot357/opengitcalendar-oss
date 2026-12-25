import { exec as defaultExec, type Exec } from './exec.ts'
import { KeychainError, check, type SecretStore } from './secret-store.ts'
import { windowsCredentialManager } from './windows-credential.ts'

export type { SecretStore } from './secret-store.ts'

/** Keychain backends per OS: macOS Keychain, Linux Secret Service, Windows Credential Manager. */
export const SERVICE = 'opengitcalendar'
export const SESSION_ACCOUNT = 'session'
export const uploadAccount = (sourceId: string): string => `upload:${sourceId}`

async function run(exec: Exec, file: string, args: string[], options: { input?: string; env?: NodeJS.ProcessEnv } = {}) {
  try {
    return await exec(file, args, options)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') throw new KeychainError(missingToolHint(file))
    throw new KeychainError('the OS keychain tool could not be started')
  }
}

function missingToolHint(file: string): string {
  if (file === 'secret-tool') return 'no keychain found: install libsecret-tools (secret-tool) and a running secret service, e.g. gnome-keyring'
  return `no keychain found (${file} is missing)`
}

/** macOS: the login keychain via `security`. Secrets go through `security -i` on stdin. */
export function macKeychain(exec: Exec = defaultExec): SecretStore {
  return {
    async get(account) {
      check(account)
      const result = await run(exec, 'security', ['find-generic-password', '-s', SERVICE, '-a', account, '-w'])
      if (result.code === 44) return undefined // errSecItemNotFound
      if (result.code !== 0) throw new KeychainError(`keychain read failed (code ${result.code})`)
      return result.stdout.replace(/\n$/, '')
    },
    async set(account, secret) {
      check(account, secret)
      const line = `add-generic-password -U -s ${SERVICE} -a ${account} -w ${secret}\n`
      const result = await run(exec, 'security', ['-i'], { input: line })
      if (result.code !== 0) throw new KeychainError(`keychain write failed (code ${result.code})`)
    },
    async delete(account) {
      check(account)
      const result = await run(exec, 'security', ['delete-generic-password', '-s', SERVICE, '-a', account])
      if (result.code !== 0 && result.code !== 44) throw new KeychainError(`keychain delete failed (code ${result.code})`)
    },
  }
}

/** Linux: the Secret Service (GNOME Keyring, KWallet) via `secret-tool`. `store` reads the secret from stdin. */
export function secretService(exec: Exec = defaultExec): SecretStore {
  const attrs = (account: string) => ['service', SERVICE, 'account', account]
  return {
    async get(account) {
      check(account)
      const result = await run(exec, 'secret-tool', ['lookup', ...attrs(account)])
      if (result.code !== 0 || result.stdout === '') return undefined
      return result.stdout.replace(/\n$/, '')
    },
    async set(account, secret) {
      check(account, secret)
      const result = await run(exec, 'secret-tool', ['store', `--label=Open Git Calendar (${account})`, ...attrs(account)], { input: secret })
      if (result.code !== 0) throw new KeychainError(`keychain write failed (code ${result.code})`)
    },
    async delete(account) {
      check(account)
      await run(exec, 'secret-tool', ['clear', ...attrs(account)])
    },
  }
}

export function osSecretStore(
  platform: NodeJS.Platform = process.platform,
  exec: Exec = defaultExec,
  env: NodeJS.ProcessEnv = process.env,
): SecretStore {
  if (platform === 'darwin') return macKeychain(exec)
  if (platform === 'win32') return windowsCredentialManager(SERVICE, exec)
  // WSL usually has no Secret Service; Windows' own Credential Manager is right there.
  if (isWsl(platform, env)) return windowsCredentialManager(SERVICE, exec, { wsl: true })
  return secretService(exec)
}

/** WSL sets WSL_DISTRO_NAME (and WSL_INTEROP when Windows programs can be run). */
export function isWsl(platform: NodeJS.Platform, env: NodeJS.ProcessEnv): boolean {
  return platform === 'linux' && (env.WSL_DISTRO_NAME ?? '') !== '' && (env.WSL_INTEROP ?? '') !== ''
}
