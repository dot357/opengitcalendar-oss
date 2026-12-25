# Open Git Calendar (open source parts)

Your commits from GitHub, GitLab, Bitbucket and company servers in one
contribution calendar. The CLI counts commits **on your machine** and sends
only `date -> value` per source. No repository names, paths, emails, commit
messages or code ever leave it. See [PRIVACY.md](PRIVACY.md).

## Quick start

**1. Your calendar.** Sign in at [opengitcalendar.com](https://opengitcalendar.com)
with GitHub or GitLab: those commits count right away, no install needed.

**2. Commits from anywhere else** (company GitLab, Bitbucket, self-hosted, client
repos). The CLI counts them on your machine (Node.js 22.18+):

```sh
npx opengitcalendar setup
```

It signs you in, asks for the email you commit with and which repos to count,
shows exactly what it would send, and uploads after your yes. For a daily sync:
`npm install -g opengitcalendar && opengitcalendar schedule install`.
More: [apps/cli/README.md](apps/cli/README.md).

**3. Show it in a README.** Replace `you` with your handle (make the profile
public on the dashboard or with `opengitcalendar profile --public`):

```md
[![My year](https://opengitcalendar.com/u/you/calendar.svg)](https://opengitcalendar.com/u/you)
```

or as HTML, with a theme (`light`, `dark`, `github`, `gitlab`):

```html
<a href="https://opengitcalendar.com/u/you"><img src="https://opengitcalendar.com/u/you/calendar.svg?theme=dark" alt="My contribution calendar"></a>
```

**4. Show it on your own site**, live, with tooltips and a year switcher: create
an embed key under Dashboard → Embed, then

```html
<script type="module" src="https://opengitcalendar.com/sdk/v1/ogc.js"></script>
<ogc-calendar handle="you" key="ogc_pk_…"></ogc-calendar>
```

More: [packages/sdk/README.md](packages/sdk/README.md).

**5. Let your coding agent do it.** For Claude Code, install the skill once:

```sh
mkdir -p ~/.claude/skills/opengitcalendar
curl -fsSL https://raw.githubusercontent.com/dot357/opengitcalendar-oss/main/skill/SKILL.md \
  -o ~/.claude/skills/opengitcalendar/SKILL.md
```

then ask "set up Open Git Calendar for my repos". The skill only runs
`opengitcalendar` commands and asks before every upload: [skill/README.md](skill/README.md).

## What is here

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
