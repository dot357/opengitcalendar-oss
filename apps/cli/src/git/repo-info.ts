import { runGit } from './run.ts'

/** stdout of a git call, or undefined when git fails (no remote, no commits, not a repo). */
async function read(args: readonly string[]): Promise<string | undefined> {
  let text = ''
  try {
    await runGit(args, (chunk) => (text += chunk))
  } catch {
    return undefined
  }
  return text
}

/**
 * The host of a git remote URL: https://, ssh://, git:// or scp-like
 * `git@host:path`. Local paths and file:// give undefined. Only the host name
 * is kept (no user, password, port or path), lower-case, without "www.".
 */
export function hostOf(url: string): string | undefined {
  const u = url.trim()
  let host: string | undefined
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(u)) {
    try {
      const parsed = new URL(u)
      host = parsed.protocol === 'file:' ? undefined : parsed.hostname
    } catch {
      host = undefined
    }
  } else {
    // scp-like [user@]host:path; a single letter before ":" is a Windows drive, not a host.
    const m = /^(?:[^@/\s]+@)?([^:/\s]+):(?!\/\/)/.exec(u)
    host = m?.[1] !== undefined && m[1].length > 1 ? m[1] : undefined
  }
  return host === undefined || host === '' ? undefined : host.toLowerCase().replace(/^www\./, '')
}

/**
 * The hosts this repo pushes to: `origin` when it exists (a fork's `upstream`
 * is someone else's), otherwise every remote. Read on this machine only;
 * nothing here is printed or sent.
 */
export async function remoteHosts(repo: string): Promise<string[]> {
  const out = await read(['-C', repo, 'config', '--get-regexp', '^remote\\..*\\.url$'])
  if (out === undefined) return []
  const remotes = new Map<string, string[]>()
  for (const line of out.split('\n')) {
    const m = /^remote\.(.+)\.url (.+)$/.exec(line.trim())
    if (m === null) continue
    const host = hostOf(m[2] as string)
    if (host === undefined) continue
    const name = m[1] as string
    remotes.set(name, [...(remotes.get(name) ?? []), host])
  }
  const hosts = remotes.get('origin') ?? [...remotes.values()].flat()
  return [...new Set(hosts)]
}

/**
 * What makes two folders the same project: their root commits. Clones and
 * worktrees of one repo share them, so discover shows them as one line. An
 * empty repo is only itself.
 */
export async function projectKey(repo: string): Promise<string> {
  const out = await read(['-C', repo, 'rev-list', '--max-parents=0', '--all'])
  const roots = (out ?? '').split('\n').map((l) => l.trim()).filter((l) => /^[0-9a-f]{40,64}$/.test(l)).sort()
  return roots.length === 0 ? `path:${repo}` : roots.join(',')
}
