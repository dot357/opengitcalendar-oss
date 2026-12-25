import { spawn } from 'node:child_process'
import { GitError } from './git-error.ts'

/**
 * Runs `git` with an argument array (never a shell) and streams stdout to
 * `onChunk`. stderr is discarded unread: it can carry paths and remote URLs
 * (EGRESS-04). On failure only the exit code is reported.
 */
export function runGit(args: readonly string[], onChunk: (chunk: string) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn('git', ['--no-pager', ...args], {
      env: gitEnv(process.env),
      stdio: ['ignore', 'pipe', 'ignore'],
      windowsHide: true,
    })
    child.stdout.setEncoding('utf8')
    child.stdout.on('data', onChunk)
    child.on('error', (error: NodeJS.ErrnoException) => {
      reject(error.code === 'ENOENT' ? new GitError('git is not installed or not on PATH') : new GitError('git could not be started'))
    })
    child.on('close', (code) => {
      if (code === 0) resolve()
      else reject(new GitError(`git exited with code ${code ?? 'unknown'}`))
    })
  })
}

/** A minimal, predictable environment for git: no system config, no prompts, no pager, C locale. */
export function gitEnv(parent: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {}
  for (const key of ['PATH', 'Path', 'HOME', 'USERPROFILE', 'SYSTEMROOT', 'XDG_CONFIG_HOME']) {
    const value = parent[key]
    if (value !== undefined) env[key] = value
  }
  return { ...env, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0', GIT_PAGER: 'cat', LC_ALL: 'C' }
}
