# Open Git Calendar (open source parts)

Your commits from GitHub, GitLab, Bitbucket and company servers in one
contribution calendar. The CLI counts commits **on your machine** and sends
only `date -> value` per source. No repository names, paths, emails, commit
messages or code ever leave it. See [PRIVACY.md](PRIVACY.md).

This repository is a read-only mirror of the open (MIT) parts:

| Folder | Package | What it is |
|---|---|---|
| `apps/cli` | `opengitcalendar` | The CLI: local scan, device login, sync, schedule |
| `packages/types` | `@opengitcalendar/types` | The upload payload and shared schemas |
| `packages/core` | `@opengitcalendar/core` | Merging, levels and the SVG renderer |
| `packages/log` | `@opengitcalendar/log` | Redacting, local-only logger |
| `packages/sdk` | `@opengitcalendar/sdk` | The web embed: your calendar on your own site |
| `skill` | – | The agent skill for Claude Code and similar agents |

The hosted service (API and website) is not open source.

## Build and test

```sh
pnpm install
pnpm build && pnpm test
```

`eslint.config.js` and `eslint/egress.js` hold the lint rules that keep network
access in `apps/cli/src/net/` and stop open code from importing the hosted
service.

## Contributing

Issues are welcome here. This mirror is generated from a private monorepo, so
pull requests are not merged directly: a maintainer re-applies accepted changes
upstream with credit, and they come back in the next mirror sync.

Security issues: please follow [SECURITY.md](SECURITY.md) and report privately.
