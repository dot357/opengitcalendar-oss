# Open Git Calendar CLI

**Show all of your work, not just what's on GitHub.**

Your GitHub profile only counts commits it can see. Work on company GitLab
servers, Bitbucket, client repos or anything self-hosted never shows up there.
`opengitcalendar` counts those commits **on your own machine** and adds them to
one contribution calendar, together with your GitHub and GitLab accounts.

[![npm](https://img.shields.io/npm/v/opengitcalendar)](https://www.npmjs.com/package/opengitcalendar)
[![license](https://img.shields.io/npm/l/opengitcalendar)](https://github.com/dot357/opengitcalendar-oss/blob/main/LICENSE)

[Website](https://opengitcalendar.com) ·
[Privacy](https://opengitcalendar.com/privacy) ·
[Source](https://github.com/dot357/opengitcalendar-oss/tree/main/apps/cli) ·
[Issues](https://github.com/dot357/opengitcalendar-oss/issues)

## What leaves your machine

Only a date and a number, per source:

```json
{ "sourceId": "…", "days": [{ "date": "2026-12-01", "value": 7 }] }
```

No repository names, paths, emails, commit messages or code. Run
`opengitcalendar sync --dry-run --json` to see the exact payload before
anything is sent. Your login token stays in the OS keychain.

## Get started

Needs Node.js 22.18 or newer.

```sh
npx opengitcalendar setup
```

`setup` walks you through it: sign in in the browser, enter the email you
commit with, pick a folder and the repos to count. It shows what it would send
and uploads only after you say yes.

For a daily background sync, install it globally and schedule it:

```sh
npm install -g opengitcalendar
opengitcalendar schedule install
```

## Show your calendar

`opengitcalendar profile --public` makes your profile public and prints your
card URL. Put the card in your GitHub profile README:

```md
[![My year](https://opengitcalendar.com/u/<you>/calendar.svg)](https://opengitcalendar.com/u/<you>)
```

or on your own site with the [`<ogc-calendar>` web component](https://www.npmjs.com/package/@opengitcalendar/sdk).

## Commands

| Command | What it does |
|---|---|
| `setup` | Guided setup: sign in, pick repos, preview, upload. Start here |
| `login` / `logout` | Connect this machine (device code, approved in the browser) |
| `discover <dir>` | Find repos under a folder and count your commits in each |
| `source add \| list \| remove \| repos \| emails` | Manage what gets counted |
| `sync` | Count and upload. `--dry-run --json` shows the exact payload |
| `status` | Login and sources at a glance |
| `profile` | Your handle and card URL; `--public` / `--private` |
| `schedule install \| remove \| status` | Daily background sync (cron, launchd, Task Scheduler) |

Step by step, for scripts:

```sh
opengitcalendar login
opengitcalendar discover ~/code --email you@work.example
opengitcalendar source add --label Work --email you@work.example --repo ~/code/app
opengitcalendar sync --dry-run --json
opengitcalendar sync
```

Exit codes: 0 ok, 1 failed, 2 usage, 3 not logged in, 4 a repo could not be
read (nothing uploaded for that source).

## Use it from a coding agent

The [agent skill](https://github.com/dot357/opengitcalendar-oss/tree/main/skill)
lets Claude Code and similar agents set it up for you. With `--json` or piped
output, the CLI prints counts and `#N` numbers instead of paths and emails, so
none of them end up in the agent's chat.

## Questions

**Does it count my GitHub commits twice?** No. Repos whose origin is on
github.com, or on a GitLab you linked, are already counted by that account, so
the CLI leaves them out while that account is linked. If you unlink it, its history
stays on your calendar and the CLI counts only commits made after it. Clones and worktrees of
the same repo count once.

**What happens when I remove a source?** `source remove <id>` stops counting it
here and keeps its days on your calendar, locked: nothing changes them any more.
`source remove <id> --delete-history` erases them too. Adding the same repos
again on this machine doesn't count the locked commits twice.

**Which commits count?** Commits you authored with one of the emails you gave
it, in the repos you picked, on every local and remote-tracking branch. Merge
commits don't count, and each commit counts once.

**Can I point it at my own server?** Yes: set `OGC_API_URL`.

More on how it works inside: [ARCHITECTURE.md](https://github.com/dot357/opengitcalendar-oss/blob/main/apps/cli/docs/ARCHITECTURE.md).

MIT licensed.
