import { runGit } from './run.ts'

/**
 * The author email the user commits with, read from their own git config
 * (`source add --git-email`). Lets an agent set up a source without the user
 * ever typing their email into a chat. Global config first, then each repo's.
 * Nothing here is printed: callers only learn whether an email was found.
 */
export async function gitAuthorEmails(repos: readonly string[], run = runGit): Promise<string[]> {
  const found = new Set<string>()
  const read = async (args: string[]) => {
    let out = ''
    try {
      await run(args, (chunk) => {
        out += chunk
      })
    } catch {
      return // not set, or not a repo: exit code 1, nothing to report
    }
    const email = out.trim().toLowerCase()
    if (email !== '') found.add(email)
  }
  await read(['config', '--global', '--get', 'user.email'])
  for (const repo of repos) await read(['-C', repo, 'config', '--get', 'user.email'])
  return [...found]
}
