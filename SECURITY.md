# Security policy

## Reporting a vulnerability

Report privately through GitHub: **Security → Report a vulnerability** on this repository (a private security advisory). Do not open a public issue, pull request or discussion for a suspected vulnerability.

Please include what you found, where (file, endpoint or package version) and how to reproduce it. You will get an acknowledgement within 7 days. Fixes are released with a GitHub security advisory and credit, unless you prefer to stay anonymous.

Anything that makes the CLI send, print or log more than `date -> value` per source (see [PRIVACY.md](PRIVACY.md)) is treated as a vulnerability.

## Reporting abuse

A profile that impersonates someone, shows illegal or abusive content, or
fakes a "verified" badge: use **Report this profile** at the bottom of the
profile page, or email abuse@opengitcalendar.com with the profile URL and what
is wrong. We confirm receipt, review the report, and can suspend the account:
its profile and cards disappear and its uploads and syncs stop, while the
owner can still sign in, see why, appeal, export and delete. Reports about
your own data go to the same address.

Art in the public gallery has its own **Report** button (you need to be signed
in). Three reports from different accounts take it down everywhere until we have
reviewed it; the artist sees that it was reported, never by whom.

Guestbook drawings need the owner's approval before anyone else sees them, and
the owner can block an author. Each signed-in visitor can leave one drawing per
calendar a day and ten a day in all, and an inbox holds at most 200 waiting.

## Supported versions

Only the latest published version of each package receives security fixes.

## How releases are protected

- npm packages are published from GitHub Actions with npm trusted publishing (OIDC). No npm token exists. Every version carries a provenance attestation.
- Publishing runs only from a `v*.*.*` release tag. Only the maintainer can create, move or delete those tags (a tag ruleset), each tag must point at a commit on `main`, and the `npm-release` environment that holds the publishing rights accepts only `main` and those tags.
- Each GitHub release includes a CycloneDX SBOM.
- Dependency install scripts are blocked, new versions must be at least 3 days old, and every GitHub Action is pinned to a full commit SHA.

Verify an installed release with:

```sh
npm audit signatures
```
