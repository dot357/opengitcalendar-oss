# src/git

The only place allowed to import `node:child_process` for git (ESLint enforces it). Nothing in this folder may touch the network.

- `run.ts` spawns `git` with an argument array (no shell), a minimal environment (no system config, no prompts, no pager) and stderr discarded, because git's stderr can carry paths and URLs.
- `scan.ts` runs `git log --all --no-merges --use-mailmap -z` per repo and keeps only commits whose author email (after `.mailmap`) exactly matches one of the source's emails. Each match becomes a salted fingerprint on its day, in the commit's own timezone. Commit hashes, messages, names and refs never leave this folder.

Prior art, studied for patterns only (no code or dependency taken):

- [IonicaBizau/git-stats](https://github.com/IonicaBizau/git-stats) and git-stats-importer (MIT): a per-day set of commit ids makes clones count once. We avoid its `--author` regex (substring) match, counted merges, HEAD-only history and machine-timezone days, and we salt the ids.
- [alexandear/import-gitlab-commits](https://github.com/alexandear/import-gitlab-commits) (MIT): exact, case-insensitive matching against the user's full email list. We key idempotence on commit identity rather than a "since" date.
