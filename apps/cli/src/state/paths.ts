import { homedir } from 'node:os'
import { join } from 'node:path'

const APP = 'opengitcalendar'

/**
 * Per-user state directory. `OGC_CONFIG_DIR` overrides it (tests, portable use);
 * otherwise XDG on Linux, Application Support on macOS, %APPDATA% on Windows.
 */
export function stateDir(env: NodeJS.ProcessEnv = process.env, platform: NodeJS.Platform = process.platform): string {
  if (env.OGC_CONFIG_DIR) return env.OGC_CONFIG_DIR
  const home = homedir()
  if (platform === 'win32') return join(env.APPDATA ?? join(home, 'AppData', 'Roaming'), APP)
  if (platform === 'darwin') return join(home, 'Library', 'Application Support', APP)
  return join(env.XDG_CONFIG_HOME ?? join(home, '.config'), APP)
}

export const saltPath = (dir: string): string => join(dir, 'salt')
export const ledgerPath = (dir: string, sourceId: string): string => join(dir, 'ledger', `${sourceId}.json`)
export const lockPath = (dir: string): string => join(dir, 'sync.lock')
