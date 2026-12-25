const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]'])

/** Accepts https endpoints, plus plain http on loopback for local development. */
export function assertSafeEndpoint(endpoint: URL): void {
  if (endpoint.protocol === 'https:') return
  if (endpoint.protocol === 'http:' && LOOPBACK.has(endpoint.hostname)) return
  throw new Error('upload endpoint must use https')
}
