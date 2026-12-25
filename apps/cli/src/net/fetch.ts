import type { FetchLike } from './uploader.ts'

/** The real network. Only src/net/ may reference fetch (EGRESS-01); everything else gets it injected. */
export const netFetch: FetchLike = (input, init) => fetch(input, init)
