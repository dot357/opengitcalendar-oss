import { z } from 'zod'
import { IsoDate } from './date.ts'
import { SourceId } from './source.ts'

/**
 * The upload contract: the ONLY shape the CLI may send. Strict objects reject
 * any extra key. Adding a field is a privacy change (SECURITY-REVIEW.md R8,
 * EGRESS-03) and needs the `privacy-review` label plus human approval.
 *
 * `value` is a daily count, or a 0-4 level when the source uploads levels only.
 */
export const PayloadDay = z.strictObject({
  date: IsoDate,
  value: z.number().int().min(0),
})
export type PayloadDay = z.infer<typeof PayloadDay>

/** Upper bound on days per upload (about ten years). */
export const MAX_PAYLOAD_DAYS = 3700

export const Payload = z.strictObject({
  sourceId: SourceId,
  days: z.array(PayloadDay).max(MAX_PAYLOAD_DAYS),
})
export type Payload = z.infer<typeof Payload>
