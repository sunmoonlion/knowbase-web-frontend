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
export const supplement = z.strictObject({ operation: uuid, answer: z.string().min(1).max(240) })
const request = z
  .strictObject({
    operation: uuid,
    source: uuid,
    kind: z.enum(['text', 'pages', 'table']),
    reason: z.string().min(1),
    pending: z.boolean(),
    reply: supplement.nullable(),
  })
  .refine((r) => !r.reply || !r.pending)
export type UploadRequest = z.infer<typeof request>
const base = z.strictObject({ material_id: uuid, version_no: number.positive() })
export type UploadBase = z.infer<typeof base>
export const row = z
  .object({
    batch: uuid,
    item: uuid,
    path: z.string(),
    base: base.nullable(),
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
    returns: z.array(request),
  })
  .refine(
    (r) =>
      r.received <= r.size &&
      (!r.returns.length ||
        (r.receipt !== null &&
          r.receipt.action !== 'reference' &&
          new Set(r.returns.map((b) => b.operation)).size === r.returns.length)) &&
      (r.state === 'saved') === (r.receipt !== null) &&
      (r.state === 'transferring') === r.missing.length > 0 &&
      (r.state !== 'ready' || r.received === r.size),
  )
export const comparison = z.object({
  review: hash,
  recognition: recognitionSchema,
  more: z.boolean(),
  candidates: z.array(
    z
      .strictObject({
        material_id: uuid,
        version_no: number.positive(),
        same_name: z.boolean(),
        same_content: z.boolean(),
        public: z.boolean(),
        next_version: number.positive().nullable(),
        name: z.string(),
        subject: z.string().nullable(),
        doc_type: z.string().nullable(),
        edition: z.string(),
        period_start: z.string().nullable(),
        period_end: z.string().nullable(),
        disclosed_on: z.string().nullable(),
      })
      .refine(
        (c) =>
          c.next_version === null ||
          (!c.same_content && !c.public && c.next_version > c.version_no),
      ),
  ),
})
export type Transfer = z.infer<typeof row>
export type Review = z.infer<typeof comparison>
export type Receipt = z.infer<typeof saved>
export type Pin = Pick<Transfer, 'batch' | 'item'>
