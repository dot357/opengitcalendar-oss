# How the CLI works inside

The user-facing guide is [../README.md](../README.md); the privacy promise is
[PRIVACY.md](../../../PRIVACY.md). This page is for contributors and for anyone
checking what the CLI does.

## Layout

- `src/net/` is the only code that may use the network. `uploader.ts` is the only
  sender of calendar data; `api.ts` handles device login and sources. A lint rule
  (`eslint/egress.js`) enforces this.
- `src/git/` runs `git`; `src/os/` runs the OS keychain tools and opens the
  browser. No other code may start processes.
- `src/state/` keeps local state in the per-user config dir (`OGC_CONFIG_DIR`
  overrides): `config.json` (sources, emails, repo paths), a random `salt`, and
  `ledger/<sourceId>.json` (day → salted commit fingerprints). Tokens are never
  written there: they live in the OS keychain (macOS Keychain, Linux Secret
  Service via `secret-tool`, Windows Credential Manager).
- `src/commands/` holds one module per command.
- `src/log/` builds the local logger: stderr only, redacted, never exported.
  `OGC_LOG_LEVEL`, `OGC_LOG_FORMAT=json` and `OGC_DEBUG=1` (full messages and
  stacks, still redacted) control it.

## Counting

`git log --all --no-merges --use-mailmap` per repo: every local and
remote-tracking ref, merge commits left out, `.mailmap` honoured. A commit counts
when its author email is one of the source's emails, on the author's own
calendar day. Each commit is stored as a salted fingerprint in the ledger, so
clones and worktrees of one repo count every commit once.

## No double counting

Commits in repos whose `origin` is on github.com, or on the GitLab the server
syncs, are already counted by a verified GitHub or GitLab source. `discover`,
`source add` and `setup` don't add those repos, and every `sync` leaves them out
while they are covered. A repo already in a source stays there and counts again
by itself if you unlink that provider. The server says which hosts your verified
sources cover; the remote host is matched on your machine and never sent.

Unlinking keeps the provider's history, locked. The server then gives the last
day it holds (`until`), and the CLI counts only later commits in those repos.
`source remove` locks a CLI source the same way and keeps its ledger; the server
lists the ids of locked sources, and commits in their ledgers are not counted in
another source. This works per machine: another computer has its own ledgers.

## Output for agents

Repo paths and emails print only when a command runs in a terminal. With
`--json` or piped output you get counts and `#N` numbers;
`discover <dir> --add-to <source> --pick 1,3` adds repos by number.

## Scheduled sync

`schedule install` writes a crontab line, a LaunchAgent or a Task Scheduler task
(on WSL a Windows task that starts the CLI through `wsl.exe`, so it can read the
tokens in the Windows Credential Manager). It runs `sync --scheduled`, which
writes to `sync.log` in the state folder (rotated at 1 MB) instead of a terminal.

## Server

The CLI talks to https://opengitcalendar.com. `OGC_API_URL` (or `endpoint` in
the config) points it at another API, for example a local one.
