import { z } from 'zod'
import { digest, number, permission, snapshot, stamp } from './contribution-copy'

const record = z.strictObject({
  material: z.uuid(),
  application: z.uuid(),
  revision: number,
  version: number,
  at: stamp,
  state: z.enum(['draft', 'pending', 'correction', 'rejected', 'approved', 'withdrawn']),
})
export const receipt = record.extend({ operation: z.uuid(), digest })
export const list = z.strictObject({
  items: z.array(record.extend({ title: z.string().min(1) })),
  after: z.uuid().nullable(),
})
export const detail = snapshot
  .extend({
    ...record.shape,
    remaining: z
      .strictObject({
        sources: z.int().nonnegative(),
        body: z.boolean(),
        attachment: z.boolean(),
        signature: z.boolean(),
      })
      .nullable(),
    event: z.uuid().nullable(),
  })
  .refine(
    (v) =>
      (v.state === 'approved') === (v.remaining !== null) &&
      (v.state !== 'approved' || !!v.event) &&
      (!v.event || ['approved', 'withdrawn'].includes(v.state)) &&
      (!v.disclosure.attachment || v.disclosure.attachment.sha256 === v.sha256),
  )
export type Application = z.infer<typeof detail>
export type Receipt = z.infer<typeof receipt>
export type Draft = {
  title: string
  body: string
  source: string
  permission: z.infer<typeof permission>
  evidence: string
  signature: string | null
  attachment: boolean
}
export type Command = { application: string; revision: number } & (
  | { action: 'submit' | 'withdraw' | 'cancel'; preview: string }
  | ({ action: 'save'; material: string; version: number } & Draft)
)
