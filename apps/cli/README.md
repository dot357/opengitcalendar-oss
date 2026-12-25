# opengitcalendar

The Open Git Calendar CLI. It counts your commits on your own machine and uploads only `date -> count` per source. See [PRIVACY.md](../../PRIVACY.md).

Quickest: `opengitcalendar setup` asks a few questions (login, email, folder, which repos), shows what would be sent, uploads after your yes and offers the daily sync.

Step by step (scripts and agents):

```sh
opengitcalendar login                      # device code, approve in the browser
opengitcalendar discover ~/code --email you@work.example
opengitcalendar source add --label Work --email you@work.example --repo ~/code/app --repo ~/code/api
opengitcalendar sync --dry-run --json      # exactly what would be sent
opengitcalendar sync
opengitcalendar schedule install          # daily background sync (needs a global install)
```

Commands: `setup`, `login`, `logout`, `source add|list|remove|repos|emails`, `discover`, `sync`, `status`, `schedule install|remove|status`. The scheduled job (crontab line, LaunchAgent or Task Scheduler task; on WSL a Windows task that starts the CLI through `wsl.exe`, so it can read the tokens in the Windows Credential Manager) runs `sync --scheduled`, which writes to `sync.log` in the state folder (rotated at 1 MB) instead of a terminal. The CLI talks to https://opengitcalendar.com; `OGC_API_URL` (or `endpoint` in the config) points it at another API, e.g. a local one. Exit codes: 0 ok, 1 failed, 2 usage, 3 not logged in, 4 a repo could not be read (nothing uploaded for that source).

**No double counting.** Commits in repos whose `origin` is on github.com, or on the GitLab this server syncs, are already counted by your verified GitHub or GitLab source. `discover`, `source add` and `setup` don't add those repos, and every `sync` leaves them out while they are covered (a repo already in a source stays there and counts again by itself if you unlink that provider) (the server says which hosts your verified sources cover; the remote host is matched on your machine and never sent). Clones and worktrees of one repo show as one `discover` entry and every commit counts once.

Repo paths and emails print only when you run a command in a terminal. With `--json` or piped output (how agents run it) you get counts and `#N` numbers; `discover <dir> --add-to <source> --pick 1,3` adds repos by number.

Layout:

- `src/net/` is the only code that may use the network. `uploader.ts` is the only sender of calendar data; `api.ts` handles device login and sources (D10).
- `src/git/` runs `git`; `src/os/` runs the OS keychain tools and opens the browser. No other code may start processes.
- `src/state/` keeps local state in the per-user config dir (`OGC_CONFIG_DIR` overrides): `config.json` (sources, emails, repo paths), a random `salt`, and `ledger/<sourceId>.json` (day → salted commit fingerprints). Tokens are never written there: they live in the OS keychain (macOS Keychain, Linux Secret Service via `secret-tool`, Windows Credential Manager).
- `src/commands/` holds one module per command.
- `src/log/` builds the local logger: stderr only, redacted, never exported. `OGC_LOG_LEVEL`, `OGC_LOG_FORMAT=json` and `OGC_DEBUG=1` (full messages and stacks, still redacted) control it.

License: MIT.
