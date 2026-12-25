# Open Git Calendar agent skill

`SKILL.md` lets a coding agent (Claude Code and others that read skills) set up and run the `opengitcalendar` CLI: login by device code, a source with `--git-email`, repositories picked by number, a dry run the user approves, the upload, and the card URL.

The skill only runs `opengitcalendar …` (`allowed-tools: Bash(opengitcalendar:*)`). It never reads git itself, always uses `--json` (which never contains paths, repository names or emails), and never asks for a token or email in the chat.

Tested end to end in Claude Code against a local API with fixture repositories (2026-11-26): 8 turns, only `opengitcalendar` commands, correct counts, and no commit text, email, repository name or path anywhere in the agent's transcript.

License: MIT.
