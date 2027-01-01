import { z } from 'zod'
import { state, versions, plan, steps } from './disposal-evidence'

const time = z.iso.datetime({ offset: true })
const count = z.int().positive()
export const removalPreview = z.object({
  material: z.uuid(),
  preview: z.string().regex(/^[a-f0-9]{64}$/),
  name: z.string(),
  versions: versions.min(1),
  folders: z.array(z.object({ id: z.uuid(), name: z.string() })),
  policy_days: count.nullable(),
})
export const ownerReceipt = z.object({
  operation: z.uuid(),
  record: z.uuid(),
  action: z.enum(['remove', 'restore', 'clear', 'stop']),
  state,
  at: time,
  revision: count,
})
const item = z.object({
  kind: z.enum(['recycle', 'special']),
  record: z.uuid(),
  material: z.uuid(),
  name: z.string().nullable(),
  state,
  revision: count,
  started: time,
  due: time.nullable(),
  folders: z.array(z.string()),
})
export const recyclePage = z.object({ records: z.array(item), after: z.uuid().nullable() })
export const recycled = item.extend({
  versions,
  history: z.array(ownerReceipt),
  recoverable: z.boolean(),
  review_at: time.nullable(),
  retention_reason: z.enum(['rights', 'privacy', 'safety', 'retention']).nullable(),
  stoppable: z.boolean(),
  clearance: z
    .strictObject({
      preview: z.string().regex(/^[a-f0-9]{64}$/),
      versions: z.array(plan).min(1),
    })
    .nullable(),
  steps,
})
export type Preview = z.infer<typeof removalPreview>
export type Receipt = z.infer<typeof ownerReceipt>
export type BinItem = z.infer<typeof item>
export type Detail = z.infer<typeof recycled>
export type Decision =
  | { action: 'remove'; view: Preview }
  | { action: 'restore' | 'clear' | 'stop'; view: Detail }
