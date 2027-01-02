import { z } from 'zod'

const time = z.iso.datetime({ offset: true })
const count = z.int().positive()
export const state = z.enum([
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
export const reason = z.enum([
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
  'processing_permission',
  'organization',
  'knowledge',
  'index',
  'reference',
  'evidence',
  'sharing',
  'contribution',
  'contribution_review',
  'supply',
  'restriction',
  'method',
  'trial',
  'unconfirmed',
])
export const versions = z.array(
  z.strictObject({
    version: count,
    created: time,
    size: z.int().nonnegative(),
    effects: z.array(reason),
  }),
)
export const plan = z.strictObject({
  version: count,
  effect: z.enum(['erase', 'release', 'review']),
  reasons: z.array(reason),
})
export const steps = z.array(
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
)
export type Steps = z.infer<typeof steps>
