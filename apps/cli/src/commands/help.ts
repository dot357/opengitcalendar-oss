import type { Command } from './types.ts'

export function usage(): string {
  return [
    'Usage: opengitcalendar <command> [options]',
    '',
    'Commands:',
    '  setup      Guided setup: log in, pick repos, preview, upload (start here)',
    '  login      Connect this machine (device code, approve in the browser)',
    '  logout     End the session; sources keep syncing',
    '  source     add | list | remove | repos | emails',
    '  discover   Find repos under folders and count your commits in each',
    '  sync       Count commits and upload date -> count (--dry-run --json shows the exact payload)',
    '  status     Login and sources at a glance',
    '  profile    Your handle and card URL; --public / --private',
    '  schedule   install | remove | status: a daily background sync',
    '  help       Show this help',
    '  version    Print the version',
    '',
    'Only date -> count per source ever leaves this machine. See PRIVACY.md.',
    '',
  ].join('\n')
}

export const help: Command = ({ out }) => {
  out.write(usage())
  return 0
}
