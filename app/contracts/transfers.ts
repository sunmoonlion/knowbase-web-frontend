import { z } from 'zod'
import { recognitionSchema } from './library'

export const uuid = z.string().uuid()
const number = z.number().int().nonnegative()
const hash = z.string().regex(/^[0-9a-f]{64}$/)
export const saved = z.object({
  action: z.enum(['new', 'append', 'reference']),
  material_id: uuid,
  version_no: number.positive(),
  folder: uuid.nullable(),
  process: z.boolean(),
})
export const row = z
  .object({
    batch: uuid,
    item: uuid,
    path: z.string(),
    size: number.positive(),
    sha256: hash,
    received: number,
    missing: z.array(number),
    expires_at: z.string().datetime({ offset: true }),
    part_size: number.positive(),
    state: z.enum([
      'transferring',
      'unconfirmed',
      'invalid',
      'ready',
      'saved',
      'removed',
      'expired',
    ]),
    receipt: saved.nullable(),
  })
  .refine(
    (r) =>
      r.received <= r.size &&
      (r.state === 'saved') === (r.receipt !== null) &&
      (r.state === 'transferring') === r.missing.length > 0 &&
      (r.state !== 'ready' || r.received === r.size),
  )
export const comparison = z.object({
  review: hash,
  recognition: recognitionSchema,
  more: z.boolean(),
  candidates: z.array(
    z.object({
      material_id: uuid,
      version_no: number.positive(),
      same_name: z.boolean(),
      same_content: z.boolean(),
      public: z.boolean(),
      append: z.boolean(),
      name: z.string(),
      subject: z.string().nullable(),
      doc_type: z.string().nullable(),
      edition: z.string(),
      period_start: z.string().nullable(),
      period_end: z.string().nullable(),
      disclosed_on: z.string().nullable(),
    }),
  ),
})
export type Transfer = z.infer<typeof row>
export type Review = z.infer<typeof comparison>
export type Receipt = z.infer<typeof saved>
export type Pin = Pick<Transfer, 'batch' | 'item'>
