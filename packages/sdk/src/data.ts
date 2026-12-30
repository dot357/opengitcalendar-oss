import type { Art, ArtMode, ArtTiming, Palette, ThemeName } from '@opengitcalendar/core'

export type Trust = 'verified' | 'stale' | 'locked' | 'self-reported' | 'flagged'

/** GET /v1/sdk/:handle (apps/api card.controller `sdk`). Only the fields the element uses are typed. */
export interface ProfileData {
  today: string
  years: number[]
  year?: number
  kind: 'counts' | 'levels'
  days: { date: string; value: number }[]
  sources: { n: number; provider: string; label: string; trust: Trust; until?: string }[]
  summary: { total: number; currentStreak: number; longestStreak: number; verified: { currentStreak: number; longestStreak: number } }
  look: { theme?: ThemeName; palette?: Palette; outline: boolean }
  updated?: string
  /** The owner's live art and how it plays; null or missing when there is none. */
  art?: (Art & { title: string; by: string; play: { mode: ArtMode; timing: ArtTiming } }) | null
  /** Only when the owner takes drawings from visitors: the latest ones they approved (by: null = a visitor). */
  guestbook?: { items: { id: string; cells: string; by: string | null }[]; more: boolean }
}

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>

/** The browser's fetch: the SDK's only network access (eslint/egress.js allows it in this file alone). */
export const browserFetch: FetchLike = (url, init) => fetch(url, init)

type EmbedErrorCode = 'not_found' | 'key_unknown' | 'origin_not_allowed' | 'network' | 'bad_response'

export class EmbedError extends Error {
  readonly code: EmbedErrorCode

  constructor(code: EmbedErrorCode, message: string) {
    super(message)
    this.code = code
  }
}

const MESSAGES: Record<EmbedErrorCode, string> = {
  not_found: 'Calendar not found.',
  key_unknown: 'This embed key is not valid for this profile.',
  origin_not_allowed: 'This site is not enabled for this embed. The owner can add it in Open Git Calendar, Dashboard, Embed.',
  network: 'Could not load the calendar.',
  bad_response: 'Could not load the calendar.',
}

/**
 * One request, no cookies (credentials: 'omit'), no referrer beyond the
 * origin. The server checks the key against the page's Origin.
 */
export async function loadProfile(api: string, handle: string, key: string, year: number | undefined, fetchImpl: FetchLike): Promise<ProfileData> {
  const url = new URL(`/v1/sdk/${encodeURIComponent(handle)}`, api)
  url.searchParams.set('key', key)
  if (year !== undefined) url.searchParams.set('year', String(year))
  let res: Response
  try {
    res = await fetchImpl(url.toString(), { credentials: 'omit', mode: 'cors', referrerPolicy: 'strict-origin', headers: { accept: 'application/json' } })
  } catch {
    throw new EmbedError('network', MESSAGES.network)
  }
  if (res.status === 404) throw new EmbedError('not_found', MESSAGES.not_found)
  if (res.status === 403) {
    const body = (await res.json().catch(() => ({}))) as { error?: unknown }
    const code = body.error === 'origin_not_allowed' ? 'origin_not_allowed' : 'key_unknown'
    throw new EmbedError(code, MESSAGES[code])
  }
  if (!res.ok) throw new EmbedError('network', MESSAGES.network)
  const data = (await res.json().catch(() => undefined)) as ProfileData | undefined
  if (data === undefined || !Array.isArray(data.days) || !Array.isArray(data.years) || typeof data.today !== 'string') throw new EmbedError('bad_response', MESSAGES.bad_response)
  return data
}
