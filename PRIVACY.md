# Privacy

Open Git Calendar shows a contribution calendar without your code, commit messages or repository names ever leaving your machine.

## What the CLI uploads

One request per source, `POST /v1/upload`, with exactly this JSON body and nothing else:

```json
{
  "sourceId": "src_8f2k1",
  "days": [
    { "date": "2026-11-20", "value": 3 },
    { "date": "2026-11-21", "value": 0 }
  ]
}
```

- `sourceId`: an opaque id the server gave the source when you added it.
- `date`: a calendar day, `YYYY-MM-DD`.
- `value`: the number of commits that day, or a level from 0 to 4 if you chose levels-only for that source.

The schema is strict ([`packages/types/src/payload.ts`](packages/types/src/payload.ts)): any extra field makes the CLI refuse to send. The upload module ([`apps/cli/src/net/uploader.ts`](apps/cli/src/net/uploader.ts)) is the only code in the CLI allowed to use the network, and it re-checks the body against this schema right before sending. `opengitcalendar sync --dry-run --json` prints exactly what would be sent.

The request also carries an upload token in the `Authorization` header. That token works for your own source only: it uploads days, asks which hosts your verified sources already count and which of your CLI sources are locked, and renews itself. It cannot read your days or change anything else.

## Other requests the CLI makes

Only these, all from [`apps/cli/src/net/api.ts`](apps/cli/src/net/api.ts):

- `opengitcalendar login`: the OAuth device-code flow. It sends the fixed client id `opengitcalendar-cli` and the device code the server issued; you approve in your browser. The CLI never sees a password.
- `opengitcalendar source add`: sends the provider (`git`), the label you typed and `counts` or `levels`. Pick a label that is not a repo or company name; the CLI warns if it looks like a path, URL or email.
- `source remove` and `logout`: the source id or the session token, nothing else. `source remove` keeps the source's days on your calendar, locked; with `--delete-history` it deletes them.
- `opengitcalendar profile`: reads your handle and whether your card is public; with `--public` or `--private` it sends only that yes/no choice.
- `sync` (also with `--dry-run`): `GET /v1/upload/coverage?locked=1` with the upload token and nothing else (`locked=1` only says that this CLI understands locked sources). The answer lists the hosts your verified GitHub or GitLab sources already count (such as `github.com`); the CLI then skips repos on those hosts on your machine, so their commits are not counted twice. For a locked source it also gives the last day that source holds, so only later commits count, and it lists the ids of your locked CLI sources.
- `discover` and `setup`: `GET /v1/sources/coverage?locked=1`, the same question with the login session instead of an upload token.
- `sync`, in the upload token's last 30 days: `POST /v1/upload/rotate` with the token and no body. The server answers with a new token, which goes into your keychain.
- `sync`, when the server refuses an expired or revoked token and you are logged in: `POST /v1/sources/<source id>/tokens` with the login session and no body, for a new upload token. A dry run never does this.

## What stays on your machine

- `config.json` in your per-user config folder: your sources, the author emails to count and the repo folders to scan.
- A random salt and, per source, a ledger of `day → fingerprint`, where a fingerprint is a salted SHA-256 of a commit id. It lets a deleted or re-cloned repo keep its history and stops clones from counting twice. Without the salt, which never leaves the machine, the fingerprints cannot be matched to commits. A source you removed but whose history is still on your calendar keeps its ledger, so its commits are not counted again; `source remove <id> --delete-history` deletes it.
- Tokens: only in your OS keychain (macOS Keychain, the Secret Service via `secret-tool` on Linux, Windows Credential Manager). They are passed to those tools on stdin, never as command arguments.

Repo paths and emails appear on screen only when you run a command yourself in a terminal. With `--json` or when the output is piped (which is how the agent skill runs the CLI), the CLI prints counts and `#1`, `#2` numbers instead.

## What is never collected

- Commit messages, hashes, diffs or file paths
- Repository names, remote URLs, branch names or hostnames
- Author names or email addresses
- Company tokens or your Open Git Calendar tokens (they stay in your OS keychain)
- Telemetry, analytics or crash reports from the CLI, the agent skill or the embed: there are none (the website asks first for optional product analytics, see below)

## What the server stores

Per account: the email address and name you sign in with (from the magic link, GitHub or GitLab), your handle and whether your profile is public, and whether search engines may index it (off unless you turn it on; only then is your public profile listed in our sitemap). If you sign in with GitHub or GitLab, the OAuth tokens it returns are stored encrypted. For each GitHub or GitLab account you link, we also keep its username, shown only to you on the dashboard. A linked account only syncs counts and never signs you in. Unlinking it deletes the account, its tokens and its username, and asks GitHub or GitLab to revoke our access. Its history stays on your calendar, locked (see below), until you delete it. Sessions store neither your IP address nor your browser's user agent. If you choose a linked account's picture as your profile picture, the server copies that account's public picture once (GitHub: `avatars.githubusercontent.com` by account id; GitLab: the public `/api/v4/users/:id` endpoint, then the picture it names), without sending your token, keeps the copy (at most 256 KB) and shows it on your public profile. Switching back to initials or unlinking the account deletes the copy. A profile banner is only the name of a pattern. Rate limits count requests per IP address, per recipient email and per account. Most are kept in memory only. The ones that must survive a restart (sign-in emails, agent sign-ups, account linking) are counted in the database under a keyed hash, which can't be turned back into the address. Each such counter is deleted within an hour after its window ends (at most a day). IP and email addresses themselves are never written to the database or logs. If you draw calendar art, we store its title, its grid and the colours you picked for it (kept apart from your contributions), a copy of the version you put live, and how it plays. The live version shows on your embed, your public profile and your art card; drafts are never shown to anyone else; deleting the art or your account removes it. Adding it to the public gallery is your choice: it then shows there with its title and your handle, others can like it, and they can copy the drawing into their own art, which names you as the source while your profile is public; a copy someone made stays theirs when you delete yours. We store which gallery art you like (only the total is shown) and which you report, with the reason and time (never shown to the artist or other users); both are deleted with your account. When art is taken down or restored, the security log keeps that for 180 days, like other account changes. If you turn on the guestbook, signed-in visitors can leave a drawing on your calendar: we store the drawing (which of the 53 × 7 squares are painted, and in which of four shades), who left it, for whom and when. You see the author's handle; nobody else sees the drawing until you approve it. An approved drawing shows on your profile and embed with the author's handle while the author's profile is public, otherwise as "a visitor". You can delete any drawing, and block an author, which deletes their waiting drawings (we keep only that you blocked them, until you unblock them; they are not told). Turning the guestbook off hides the approved ones. Drawings are deleted with either account, and both of you get them in your export. While a visitor draws on an embed, nothing leaves their browser until they press **Leave it for @you**: that opens our site with the drawing in the link's `#` part (browsers do not send it to any server), and only the **Send** button there stores it. If you turn on the embed for your website, we store its public key and the site address you list for it; turning the embed off stops the key at once. Upload tokens are stored only as a hash and expire after 90 days; the CLI renews its token during a sync in the last 30 days, and the old one stops working 7 days later.

Accounts an agent creates for you (before you have one) are private and unclaimed. The email address given to claim one is kept only with its one-hour confirmation link and deleted within about an hour after that link expires; the account itself gets the address only once you open the link. Unclaimed accounts are deleted with everything in them after 7 days.

Per source: a label and type you chose, and `date -> value` rows. Labels stay private unless you turn on "show source labels" in your profile; only then does the public card's per-source legend (`mode=dominant`) show them. Without it, that legend reads "Source 1", "Source 2". Days older than 7 days are frozen and cannot be rewritten. Deleting a source's history deletes its rows; deleting your account deletes everything.

**Locked history.** When you unlink an account, stop syncing it or stop a CLI source, we keep that source's label, type and `date -> value` rows and lock them: no sync and no upload changes them any more. They stay part of your calendar, and a synced source shows until which month it was verified. We also keep when it was locked, the day of its last sync and, for a GitHub or GitLab account, a keyed hash of the account's id. The hash cannot be turned back into the account; it only lets us recognise the same account when it is linked again. If you link it again, its history resumes instead of being counted twice, and the hash is deleted. If it is linked on another profile, your days stay but show as self-reported, because an account is verified on one profile only. **Delete history** on the dashboard erases a source with everything above, locked or not, at any time. Days deleted by an unlink from before locking existed cannot be brought back.

**Your data and deleting it.** Settings, "Download my data", gives you everything above as one JSON file. Deleting your account needs a sign-in from the last 10 minutes; it asks GitHub and GitLab to revoke our access and then deletes everything at once. Your profile and cards stop at once; copies others cached (browsers, the image proxy behind GitHub READMEs) can show for up to 30 minutes. Chat apps and social networks keep their own copy of a link preview, and search engines keep a result until they visit the page again; how long is up to them. The same goes when you make your profile private.

**Security log.** We record when an account is deleted, a GitHub or GitLab account is linked or unlinked, and when an account is suspended or the suspension is lifted: the kind of change, the time, the provider, and a keyed hash that stands for the account. No IP address, email, handle or account id. The hash lets us see one account's changes together (for example, after an abuse report) and cannot be turned back into the account. Entries are deleted after 180 days.

**Usage counts.** For running the service we count, per day, how many cards were served, embed requests, CLI uploads and emails were sent: one number per day and kind, nothing about who asked (no IP address, browser, handle or account). For embeds we also count requests per embed key, under the key's random id; once the key or the account is deleted, that id points to no one.

**QR sign-in.** When you show a sign-in QR code on a computer, we store the browser and system name of that computer (like "Chrome on Windows", read from its user agent, nothing else) so your phone can show it before you approve. The record is deleted within about an hour of the code expiring, 2 minutes after it was made.

## GitHub and GitLab sources (synced by the server)

Signing up with GitHub or GitLab adds that account as a source and starts its first sync right away; the sign-in page says so before you click. Signing up with an email link adds none, and signing in again never brings back a source you removed. Linking an account from the dashboard adds it as a source, or resumes it, in the same way. You can stop syncing on the dashboard at any time, which keeps the days on your calendar, locked, until you delete them.

If you have a GitHub source, the server uses your stored GitHub token to ask GitHub's GraphQL API for your contribution calendar: only the date and count for each day, and the list of years you have contributions in. It asks about no repositories, commits or other data, and keeps nothing else from the answer. It syncs at least once a day (currently every 6 hours), plus whenever you press "sync now". It stores the same `date -> value` rows as other sources, plus when the last sync succeeded. GitHub is the source of truth here, so these days can change later, unlike frozen uploads. These sources take no uploads, and their badge reads "verified". After 7 days without a good sync it reads "stale". If the source was locked before and you linked the account again, days from before the lock can only go up. Revoke access at any time in GitHub's settings under Applications, or unlink the account here.

A GitLab source uses GitLab's documented events API with your stored GitLab token (`GET /api/v4/events`, scope `read_user`): all your history on the first sync, the last 31 days after that. That API returns more than we need: event titles, project ids and push details. The server reads only each event's timestamp and type, counts the types GitLab's own contribution calendar counts (pushes, merge requests and issues opened, closed, merged or approved, and comments) per UTC day, and throws the rest away. It is never stored or logged. Your token is used only for this sync and to revoke access when you unlink; we never use it for anything else, including support or debugging. Revoke access in GitLab under Preferences, Applications, or unlink the account here.

If you also scan repos from the same provider with the CLI, the card counts each day as the higher of your synced sources of that provider (two linked accounts add up) and the sum of your CLI sources, so the same work is not counted twice.

## Email

Sign-in links and account-claim confirmations are sent through [Resend](https://resend.com) from its EU region (Ireland). Resend receives the recipient address, the subject and the message, which holds only the one-time link. We send no other email: no newsletters and no tracking pixels.

Email you send to support@ or abuse@opengitcalendar.com is received by Cloudflare Email Routing, which forwards it to the maintainer's Microsoft Outlook mailbox, where we read and answer it. We delete it once the matter is settled. Cloudflare also runs the domain's DNS (every record DNS only: website traffic does not pass through Cloudflare).

## Website

The website loads nothing from third parties: no web fonts, icon services, ads or tracking pixels, and the framework's telemetry is off. Its only necessary cookie is the sign-in session; a second one remembers your cookie choice.

**Anonymous website request counts.** The web server counts successful HTML requests in fixed page and source categories, excluding admin, one-time sign-in and other sensitive routes. Campaign-tagged visits are counted for any source; named campaign labels are accepted only from a small operator-configured list. Only the date, category and total are stored in the existing daily metrics table. Full URLs, raw query values, referral URLs, click IDs, handles, cookies, visitor/account IDs, IP addresses and browser identifiers are never stored or forwarded for these counts. Obvious crawlers and prefetches are excluded, but these are approximate document request counts, not unique visitors or verified human sessions. They do not measure SPA navigation or link any visitor to a signup. No browser storage, tracking scripts or third-party analytics are required; the counts are collected even if optional analytics is declined. They use the service's own web server and database.

**Optional Reddit advertising measurement, only with separate consent.** If this integration is configured, visitors can choose advertising measurement independently of optional product analytics. Only after a yes, a Reddit ad click ID from the landing URL is kept in the current browser tab, at most seven days, and deleted on withdrawal or expiry. Our own server sends a PageVisit or verified recent SignUp conversion to Reddit's Conversions API with the click ID, event time and type, a fixed page URL, and an event-specific deduplication identifier. No raw account ID, email, phone number, IP address, user-agent, full URL, referrer, contributions or repo data is sent to Reddit. The browser never loads Reddit's third-party tracking code. No events are sent if consent is declined or the integration is not configured. Withdrawal stops future sends; previously shared data is subject to Reddit's privacy policy. The token is server-only and staging uses explicit Reddit test mode.

**Optional analytics, only if you allow it.** The cookie notice on our own pages (the home page and the signed-in pages) asks once; "Only necessary" is as easy as "Allow analytics", and "Cookie settings" at the bottom of the page changes your answer. If you allow it, the site loads [PostHog](https://posthog.com) (EU Cloud, Frankfurt), bundled with the site, not from PostHog's servers, and sends: page views (the address without anything after `?` or `#`), your account's internal id and email address once you are signed in, and these events: signed up (and whether by GitHub, GitLab, email or agent), a GitHub or GitLab account linked, profile made public or hidden, embed key made, embed site added or removed, art put live or into the gallery, a CLI login approved, an agent account claimed, the setup prompt copied, and which sign-up button was pressed. It also stores PostHog's own id for your browser in a cookie and local storage. It never sends your name, handle, contributions, repositories or art. No clicks are recorded automatically and nothing is recorded on screen. Saying no, or taking it back later, stops it and clears PostHog's id. Embeds on other sites, the SDK, the CLI and the agent skill never load PostHog. Pages are sent with a strict content security policy, so the browser refuses scripts from anywhere else. Approving a CLI or agent login on `/device` and confirming a claim on `/claim` each need a click: opening the link alone does nothing, so a mail scanner that follows links cannot act for you.

## Server logs and tracing

The API keeps operational logs and OpenTelemetry traces so it can be run and debugged: request method, path, status, timing and error details. Upload bodies are not logged. Tokens, emails, OAuth codes and other secrets are redacted before anything is written. The CLI sends none of this: it has no telemetry and logs only to your own terminal.

## Hosting and retention

Open Git Calendar is run by Emre Can Eskimez, the data controller: support@opengitcalendar.com.

The website, API and database run on [Fly.io](https://fly.io) in Amsterdam, the Netherlands. Fly.io keeps the operational logs for up to 7 days. Deleted data can remain in Fly.io's database backups until those expire; backups are used only to recover from a failure.

The website's `/privacy` page is the readable version of this file, with the legal bases, your rights and the contact address. Both change together.

## Agent skill

The agent skill in `skill/` only runs `opengitcalendar` commands. It never runs `git` or reads your repositories itself.
