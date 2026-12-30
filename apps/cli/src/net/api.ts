import { Coverage, CreateSource, Handle, SourceId } from '@opengitcalendar/types'
import { assertSafeEndpoint } from './endpoint.ts'
import { ApiError } from './api-error.ts'
import { NetworkError } from './network-error.ts'
import type { FetchLike } from './uploader.ts'

/**
 * Account calls for login, source management and the profile (D10). They
 * send only device-flow fields, the session token, a source label the user
 * typed, the profile visibility boolean and server ids. Calendar data goes through uploader.ts and nowhere else.
 * Response bodies are read field by field and never echoed or logged.
 */
export const CLI_CLIENT_ID = 'opengitcalendar-cli'
const DEVICE_GRANT = 'urn:ietf:params:oauth:grant-type:device_code'

export interface Api {
  endpoint: URL
  fetch: FetchLike
}

export interface DeviceCode {
  deviceCode: string
  userCode: string
  verificationUri: string
  verificationUriComplete: string | undefined
  expiresIn: number
  interval: number
}

export type DeviceTokenResult =
  | { status: 'approved'; token: string }
  | { status: 'pending' | 'slow_down' | 'denied' | 'expired' }

export interface CreatedSource {
  sourceId: string
  uploadToken: string
  /** ISO time the token expires (servers since OGC-17; absent from older ones). */
  uploadTokenExpiresAt?: string
}

const UPLOAD_TOKEN = /^ogc_up_[A-Za-z0-9_-]{43}$/
const isoOrUndefined = (value: unknown): string | undefined => (typeof value === 'string' && !Number.isNaN(Date.parse(value)) ? value : undefined)

async function call(api: Api, method: string, path: string, options: { token?: string; body?: unknown } = {}): Promise<Response> {
  assertSafeEndpoint(api.endpoint)
  const headers: Record<string, string> = { accept: 'application/json' }
  if (options.body !== undefined) headers['content-type'] = 'application/json'
  if (options.token !== undefined) headers.authorization = `Bearer ${options.token}`
  const init: RequestInit = { method, headers, redirect: 'error' }
  if (options.body !== undefined) init.body = JSON.stringify(options.body)
  try {
    return await api.fetch(new URL(path, api.endpoint), init)
  } catch (error) {
    throw new NetworkError(api.endpoint, error)
  }
}

async function json(response: Response): Promise<Record<string, unknown>> {
  try {
    const data: unknown = await response.json()
    if (typeof data === 'object' && data !== null && !Array.isArray(data)) return data as Record<string, unknown>
  } catch {
    // fall through
  }
  throw new ApiError(response.status, 'unexpected response')
}

const str = (data: Record<string, unknown>, key: string): string => {
  const value = data[key]
  if (typeof value !== 'string' || value === '') throw new ApiError(0, 'unexpected response')
  return value
}
const num = (data: Record<string, unknown>, key: string, fallback: number): number => {
  const value = data[key]
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : fallback
}

/** Starts the device-code login (RFC 8628). */
export async function requestDeviceCode(api: Api): Promise<DeviceCode> {
  const response = await call(api, 'POST', '/api/auth/device/code', { body: { client_id: CLI_CLIENT_ID } })
  if (!response.ok) throw new ApiError(response.status, 'login could not start')
  const data = await json(response)
  const complete = data.verification_uri_complete
  return {
    deviceCode: str(data, 'device_code'),
    userCode: str(data, 'user_code'),
    verificationUri: safeHttpUrl(str(data, 'verification_uri')),
    verificationUriComplete: typeof complete === 'string' ? safeHttpUrl(complete) : undefined,
    expiresIn: num(data, 'expires_in', 900),
    interval: num(data, 'interval', 5),
  }
}

/** One poll of the device token endpoint. */
export async function pollDeviceToken(api: Api, deviceCode: string): Promise<DeviceTokenResult> {
  const response = await call(api, 'POST', '/api/auth/device/token', {
    body: { grant_type: DEVICE_GRANT, device_code: deviceCode, client_id: CLI_CLIENT_ID },
  })
  const data = await json(response)
  if (response.ok) return { status: 'approved', token: str(data, 'access_token') }
  switch (data.error) {
    case 'authorization_pending':
      return { status: 'pending' }
    case 'slow_down':
      return { status: 'slow_down' }
    case 'access_denied':
      return { status: 'denied' }
    case 'expired_token':
    case 'invalid_grant':
      return { status: 'expired' }
    default:
      throw new ApiError(response.status, 'login failed')
  }
}

/** Creates a source; the upload token comes back once and goes straight to the keychain. */
export async function createSource(api: Api, session: string, input: { label: string; kind: 'counts' | 'levels' }): Promise<CreatedSource> {
  const body = CreateSource.parse({ provider: 'git', label: input.label, kind: input.kind })
  const response = await call(api, 'POST', '/v1/sources', { token: session, body })
  if (!response.ok) throw new ApiError(response.status, 'source could not be created')
  const data = await json(response)
  const source = data.source
  if (typeof source !== 'object' || source === null) throw new ApiError(response.status, 'unexpected response')
  const expires = isoOrUndefined(data.uploadTokenExpiresAt)
  return {
    sourceId: SourceId.parse((source as Record<string, unknown>).id),
    uploadToken: str(data, 'uploadToken'),
    ...(expires === undefined ? {} : { uploadTokenExpiresAt: expires }),
  }
}

export interface IssuedToken {
  uploadToken: string
  expiresAt?: string
}

/**
 * Renews an upload token in its last 30 days (OGC-17): the server answers
 * with a new token, or with the current expiry when it is too early.
 * 401: this token expired or was revoked.
 */
export async function rotateUploadToken(api: Api, token: string): Promise<{ rotated: false; expiresAt?: string } | ({ rotated: true } & IssuedToken)> {
  const response = await call(api, 'POST', '/v1/upload/rotate', { token })
  if (!response.ok) throw new ApiError(response.status, 'the upload token could not be renewed')
  const data = await json(response)
  const expires = isoOrUndefined(data.expiresAt)
  if (data.rotated !== true) return { rotated: false, ...(expires === undefined ? {} : { expiresAt: expires }) }
  const next = str(data, 'uploadToken')
  if (!UPLOAD_TOKEN.test(next)) throw new ApiError(response.status, 'unexpected response')
  return { rotated: true, uploadToken: next, ...(expires === undefined ? {} : { expiresAt: expires }) }
}

/** A new upload token for an existing source, with the login session (after the old one expired). */
export async function issueUploadToken(api: Api, session: string, sourceId: string): Promise<IssuedToken> {
  const response = await call(api, 'POST', `/v1/sources/${encodeURIComponent(SourceId.parse(sourceId))}/tokens`, { token: session })
  if (response.status === 409) throw new ApiError(409, 'this source is locked: its history stays on your calendar, but it takes no uploads. Remove it with `opengitcalendar source remove` and add a new one')
  if (!response.ok) throw new ApiError(response.status, 'a new upload token could not be issued')
  const data = await json(response)
  const next = str(data, 'uploadToken')
  if (!UPLOAD_TOKEN.test(next)) throw new ApiError(response.status, 'unexpected response')
  const expires = isoOrUndefined(data.expiresAt)
  return { uploadToken: next, ...(expires === undefined ? {} : { expiresAt: expires }) }
}

/**
 * Stops a source on the server and keeps its days there, locked (OGC-31).
 * `locked: false`: there were no days to keep, or the source is already gone.
 */
export async function lockSource(api: Api, session: string, sourceId: string): Promise<{ locked: boolean }> {
  const response = await call(api, 'POST', `/v1/sources/${encodeURIComponent(SourceId.parse(sourceId))}/lock`, { token: session })
  if (response.status === 404) return { locked: false }
  if (!response.ok) throw new ApiError(response.status, 'source could not be stopped')
  return { locked: (await json(response)).locked === true }
}

/** Deletes a source on the server: its days and tokens go with it. A missing source counts as deleted. */
export async function deleteSource(api: Api, session: string, sourceId: string): Promise<void> {
  const response = await call(api, 'DELETE', `/v1/sources/${encodeURIComponent(SourceId.parse(sourceId))}`, { token: session })
  if (!response.ok && response.status !== 404) throw new ApiError(response.status, 'source could not be deleted')
}

export interface Profile {
  handle: string
  public: boolean
  claimed: boolean
}

/** The user's profile (handle and visibility); `public` changes visibility first. */
export async function profile(api: Api, session: string, update?: { public: boolean }): Promise<Profile> {
  const response =
    update === undefined
      ? await call(api, 'GET', '/v1/me', { token: session })
      : await call(api, 'PATCH', '/v1/me', { token: session, body: { public: update.public } })
  if (response.status === 409) throw new ApiError(409, 'claim the account before making it public')
  if (!response.ok) throw new ApiError(response.status, 'profile could not be read')
  const data = await json(response)
  return { handle: Handle.parse(data.handle), public: data.public === true, claimed: data.claimed === true }
}

/**
 * Hosts the user's verified sources already count, so their repos are never
 * counted again (no double reporting). `token` is the session (discover,
 * setup) or a source's upload token (sync, which may run without a session).
 * `locked=1`: this CLI understands locked sources in the answer (OGC-31).
 */
export async function coverage(api: Api, token: { session: string } | { upload: string }): Promise<Coverage> {
  const response = 'session' in token
    ? await call(api, 'GET', '/v1/sources/coverage?locked=1', { token: token.session })
    : await call(api, 'GET', '/v1/upload/coverage?locked=1', { token: token.upload })
  // 403 on the upload-token route: the account is suspended (OGC-17), same wording as the uploader.
  if (response.status === 403 && 'upload' in token) throw new ApiError(403, 'refused: the account is suspended; sign in on the website to see why')
  if (!response.ok) throw new ApiError(response.status, 'could not check which repos your verified sources already count')
  const parsed = Coverage.safeParse(await json(response))
  if (!parsed.success) throw new ApiError(response.status, 'unexpected response')
  return parsed.data
}

/** Ends the session on the server. */
export async function signOut(api: Api, session: string): Promise<void> {
  const response = await call(api, 'POST', '/api/auth/sign-out', { token: session, body: {} })
  if (!response.ok && response.status !== 401) throw new ApiError(response.status, 'sign-out failed')
}

/** The verification link is shown to the user, so it must be a plain http(s) URL with no control characters. */
function safeHttpUrl(value: string): string {
  let url: URL
  try {
    url = new URL(value)
  } catch {
    throw new ApiError(0, 'unexpected response')
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new ApiError(0, 'unexpected response')
  return url.href
}
