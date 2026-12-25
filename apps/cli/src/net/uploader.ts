import { Payload } from '@opengitcalendar/types'
import { assertSafeEndpoint } from './endpoint.ts'
import { NetworkError } from './network-error.ts'
import { UploadError } from './upload-error.ts'

/**
 * The ONLY module in the CLI that may talk to the network (ESLint bans fetch,
 * node:http(s) and node:net everywhere else). Whatever the caller passes is
 * re-parsed with the strict Payload schema right before it is sent, so nothing
 * beyond sourceId + date -> value can leave the machine.
 */
export interface UploadTarget {
  endpoint: URL
  token: string
}

export type FetchLike = (input: URL, init: RequestInit) => Promise<Response>

export const UPLOAD_PATH = '/v1/upload'

export async function upload(
  target: UploadTarget,
  payload: unknown,
  fetchImpl: FetchLike = fetch,
): Promise<void> {
  assertSafeEndpoint(target.endpoint)
  const body = JSON.stringify(Payload.parse(payload))
  let response: Response
  try {
    response = await fetchImpl(new URL(UPLOAD_PATH, target.endpoint), {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${target.token}` },
      body,
      redirect: 'error',
    })
  } catch (error) {
    throw new NetworkError(target.endpoint, error)
  }
  if (!response.ok) throw new UploadError(response.status)
}
