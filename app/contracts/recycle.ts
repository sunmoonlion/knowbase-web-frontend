import { z } from 'zod'

const time = z.iso.datetime({ offset: true })
const count = z.int().positive()
const state = z.enum([
  'recycled',
  'restored',
  'held',
  'clearing',
  'retained',
  'cleared',
  'stopped',
  'reconcile',
  'restricted',
  'review',
  'returned',
  'approved',
])
const reason = z.enum([
  'display',
  'expert',
  'frozen',
  'market',
  'holding',
  'purchase',
  'use',
  'grant',
  'subscription',
  'processing',
  'organization',
  'knowledge',
  'index',
  'reference',
  'evidence',
  'sharing',
  'supply',
  'restriction',
  'method',
  'trial',
  'unconfirmed',
])
const versions = z.array(
  z.object({
    version: count,
    created: time,
    size: z.int().nonnegative(),
    effects: z.array(reason),
  }),
)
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
  stoppable: z.boolean(),
  clearance: z
    .strictObject({
      preview: z.string().regex(/^[a-f0-9]{64}$/),
      versions: z
        .array(
          z.strictObject({
            version: count,
            effect: z.enum(['erase', 'release', 'review']),
            reasons: z.array(reason),
          }),
        )
        .min(1),
    })
    .nullable(),
  steps: z.array(
    z.strictObject({
      operation: z.uuid(),
      version: count,
      part: z.enum([
        'relations',
        'original',
        'text',
        'pages',
        'facts',
        'derivatives',
        'cache',
        'web_index',
        'evidence_index',
        'supply',
      ]),
      state: z.enum([
        'waiting',
        'executing',
        'unknown',
        'released',
        'cleared',
        'retained',
        'failed',
        'stopped',
      ]),
      updated: time,
      keep_until: time.nullable(),
      reasons: z.array(reason),
    }),
  ),
})
export type Preview = z.infer<typeof removalPreview>
export type Receipt = z.infer<typeof ownerReceipt>
export type BinItem = z.infer<typeof item>
export type Detail = z.infer<typeof recycled>
export type Decision =
  | { action: 'remove'; view: Preview }
  | { action: 'restore' | 'clear' | 'stop'; view: Detail }
