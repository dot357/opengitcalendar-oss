import { z } from 'zod'

/** Public profile handle: lower-case letters, digits and single dashes, 1-39 chars (GitHub-like). */
export const Handle = z.string().regex(/^(?!-)(?!.*--)[a-z0-9-]{1,39}(?<!-)$/)
export type Handle = z.infer<typeof Handle>

/**
 * Handles nobody can pick: our own names, roles people trust, the providers,
 * and words that read as pages of the site. A profile at /u/support or
 * /u/opengitcalendar would pass for us. Lookups still use Handle, so a
 * profile created before a word was added keeps working.
 */
export const RESERVED_HANDLES: ReadonlySet<string> = new Set([
  'about', 'abuse', 'account', 'accounts', 'admin', 'administrator', 'anonymous', 'api', 'auth', 'billing', 'blog',
  'bitbucket', 'callback', 'claim', 'contact', 'dashboard', 'demo', 'device', 'docs', 'email', 'explore', 'github',
  'gitlab', 'help', 'home', 'info', 'legal', 'login', 'logout', 'mail', 'me', 'mod', 'moderator', 'new', 'null',
  'oauth', 'official', 'ogc', 'owner', 'postmaster', 'pricing', 'privacy', 'register', 'root', 'security', 'settings',
  'sign-in', 'sign-up', 'signin', 'signup', 'staff', 'status', 'support', 'system', 'team', 'terms', 'u', 'undefined',
  'user', 'users', 'webmaster', 'www',
])

/** True for reserved words and anything containing our name (opengitcalendar, open-git-calendar). */
export function isReservedHandle(handle: string): boolean {
  return RESERVED_HANDLES.has(handle) || handle.replace(/-/g, '').includes('opengitcalendar')
}

/** A handle someone chooses (profile settings, the sign-up default): valid and not reserved. */
export const NewHandle = Handle.refine((h) => !isReservedHandle(h), { message: 'This handle is reserved' })

/** Card themes (packages/core THEMES) plus "custom", the owner's own palette. Keep in sync with core's THEME_INFO. */
export const CardTheme = z.enum([
  'light',
  'dark',
  'auto',
  'high-contrast',
  'grove',
  'grove-dark',
  'grove-high-contrast',
  'ember',
  'ember-dark',
  'ocean',
  'sunset',
  'mono',
  'custom',
])
export type CardTheme = z.infer<typeof CardTheme>

/**
 * Theme names before the pre-launch rename: still accepted in card URLs
 * (?theme=) and settings, so existing embeds keep their look.
 */
export const LEGACY_THEME_NAMES: Readonly<Record<string, CardTheme>> = {
  github: 'grove',
  'github-dark': 'grove-dark',
  'github-high-contrast': 'grove-high-contrast',
  gitlab: 'ember',
  'gitlab-dark': 'ember-dark',
}

/** #rrggbb; stored lower-case by the API. */
const Hex = z.string().regex(/^#[0-9a-fA-F]{6}$/)
/** An owner's own card palette (theme "custom"). */
export const CardPalette = z.strictObject({
  background: Hex,
  border: Hex,
  text: Hex,
  muted: Hex,
  levels: z.tuple([Hex, Hex, Hex, Hex, Hex]),
})
export type CardPalette = z.infer<typeof CardPalette>

/** Profile banner: a pattern drawn in the card theme's colours ("none" = no banner). */
export const Banner = z.enum(['none', 'pixels', 'stripes', 'dots', 'waves', 'gradient'])
export type Banner = z.infer<typeof Banner>

/** Use the public picture of one of your linked GitHub/GitLab accounts as your avatar. */
export const AvatarFromAccount = z.strictObject({ accountId: z.string().min(1).max(100) })
export type AvatarFromAccount = z.infer<typeof AvatarFromAccount>

export const ProfileUpdate = z.strictObject({
  handle: NewHandle.optional(),
  public: z.boolean().optional(),
  /** Show your source labels in the public card's per-source legend (mode=dominant). Off by default. */
  showSourceLabels: z.boolean().optional(),
  /** Show "Updated <date of your latest sync or upload>" on your cards. Off by default. */
  showUpdated: z.boolean().optional(),
  /** Default theme of your cards and profile page; a ?theme= in a card URL still wins. */
  cardTheme: CardTheme.optional(),
  /** Your palette for theme "custom". */
  cardPalette: CardPalette.optional(),
  /** Outline every cell, in any theme. */
  cardOutline: z.boolean().optional(),
  /** Let profile visitors open the per-source breakdown (each source's own calendar). Off by default. */
  showBreakdown: z.boolean().optional(),
  /** Let search engines index your public profile and list it in the sitemap. Off by default. */
  searchable: z.boolean().optional(),
  /** Banner pattern on your profile page. */
  banner: Banner.optional(),
  /** Let signed-in visitors leave drawings on your embed, which you approve (OGC-8 P9). Off by default. */
  guestbook: z.boolean().optional(),
})
export type ProfileUpdate = z.infer<typeof ProfileUpdate>

export const Provider = z.enum(['github', 'gitlab', 'bitbucket', 'git'])
export type Provider = z.infer<typeof Provider>

/** What the user names a source. Shown on their own dashboard and escaped on render. */
export const SourceLabel = z.string().trim().min(1).max(60)

/** PATCH /v1/sources/:id: rename a source, e.g. "Work" and "Personal" for two GitHub accounts. */
export const RenameSource = z.strictObject({ label: SourceLabel })
export type RenameSource = z.infer<typeof RenameSource>

export const CreateSource = z.strictObject({
  provider: Provider,
  label: SourceLabel,
  kind: z.enum(['counts', 'levels']).default('counts'),
})
export type CreateSource = z.infer<typeof CreateSource>

/** A source the server syncs from the user's linked GitHub or GitLab account (P7.2). Label defaults to the provider name. */
export const CreateOAuthSource = z.strictObject({
  label: SourceLabel.optional(),
  /** Which linked account to sync (GET /v1/accounts); default: the newest one without a source. */
  accountId: z.string().min(1).max(64).optional(),
})
export type CreateOAuthSource = z.infer<typeof CreateOAuthSource>

const flag = z.enum(['true', 'false', '1', '0']).transform((v) => v === 'true' || v === '1')

/**
 * Query parameters of the public card (spec 04, after github-readme-stats).
 * Unknown parameters are dropped and an invalid value counts as absent, so
 * a bad link still renders the default card. Colours are validated again by
 * the renderer (hex only).
 */
export const CardQuery = z.object({
  theme: CardTheme.optional().catch(undefined),
  bg: z.string().max(9).optional().catch(undefined),
  border: z.string().max(9).optional().catch(undefined),
  text: z.string().max(9).optional().catch(undefined),
  muted: z.string().max(9).optional().catch(undefined),
  year: z.coerce.number().int().min(2000).max(2100).optional().catch(undefined),
  week_start: z.enum(['0', '1']).transform(Number).optional().catch(undefined),
  mode: z.enum(['merged', 'dominant']).optional().catch(undefined),
  hide_title: flag.optional().catch(undefined),
  hide_legend: flag.optional().catch(undefined),
  radius: z.coerce.number().int().min(0).max(5).optional().catch(undefined),
  animate: flag.optional().catch(undefined),
  /** art.svg: how the art plays here, instead of the owner's setting; only = the art without the calendar. */
  play: z.enum(['loop', 'reveal', 'outro', 'only']).optional().catch(undefined),
  /** One source's calendar or stats (1 = first in the breakdown list); only with the owner's breakdown opt-in. */
  source: z.coerce.number().int().min(1).max(100).optional().catch(undefined),
})
export type CardQuery = z.infer<typeof CardQuery>

/** Claim token an agent gets with an unclaimed account (P4.6). */
export const ClaimToken = z.string().regex(/^ogc_claim_[A-Za-z0-9_-]{43}$/)

export const ClaimRequest = z.strictObject({
  claimToken: ClaimToken,
  email: z.email().max(254),
})
export type ClaimRequest = z.infer<typeof ClaimRequest>
