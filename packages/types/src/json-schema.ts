import { z } from 'zod'
import { CardQuery, ClaimRequest, CreateSource, ProfileUpdate } from './account.ts'
import { Payload } from './payload.ts'

/** JSON Schemas of the public contracts, for the OpenAPI document (P4.6). Generated, never hand-written. */
export function jsonSchemas(): Record<string, unknown> {
  return {
    Payload: z.toJSONSchema(Payload),
    CreateSource: z.toJSONSchema(CreateSource, { io: 'input' }),
    ProfileUpdate: z.toJSONSchema(ProfileUpdate),
    ClaimRequest: z.toJSONSchema(ClaimRequest),
    CardQuery: z.toJSONSchema(CardQuery, { io: 'input' }),
  }
}
