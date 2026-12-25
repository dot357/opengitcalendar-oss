import { spawn } from 'node:child_process'

export interface ExecResult {
  code: number
  stdout: string
}

/** Runs a program with an argument array (no shell). */
export type Exec = (file: string, args: readonly string[], options?: { input?: string; env?: NodeJS.ProcessEnv }) => Promise<ExecResult>

/**
 * Default Exec. Secrets go in through stdin, never argv (argv is visible in
 * `ps`). stdout may hold a secret, so callers must not log it; stderr is
 * discarded because OS tools can print paths there.
 */
export const exec: Exec = (file, args, options = {}) =>
  new Promise((resolve, reject) => {
    const child = spawn(file, [...args], {
      env: options.env ?? process.env,
      stdio: ['pipe', 'pipe', 'ignore'],
      windowsHide: true,
    })
    let stdout = ''
    child.stdout.setEncoding('utf8')
    child.stdout.on('data', (chunk: string) => (stdout += chunk))
    child.on('error', reject)
    child.on('close', (code) => resolve({ code: code ?? 1, stdout }))
    child.stdin.end(options.input ?? '')
  })
