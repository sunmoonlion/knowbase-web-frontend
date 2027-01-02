import { z } from 'zod'

export const digest = z.string().regex(/^[a-f0-9]{64}$/)
export const number = z.int().positive()
export const stamp = z.iso.datetime({ offset: true })
export const permission = z.enum(['unknown', 'creator', 'license'])
export const fields = z.enum([
  'title',
  'body',
  'source',
  'permission',
  'signature',
  'attachment',
  'version',
])
export const disclosure = z.strictObject({
  title: z.string().min(1).max(180),
  body: z.string().max(32000),
  source: z.string().max(800),
  signature: z.string().min(1).max(100).nullable(),
  attachment: z
    .strictObject({ sha256: digest, size: z.int().nonnegative(), media: z.string().min(1) })
    .nullable(),
})
export const opinion = z.strictObject({
  action: z.enum(['return', 'reject', 'approve']),
  reason: z.string().min(1),
  fields: z.array(fields),
  materials: z.string(),
})
export const edition = z.strictObject({ version: number, sha256: digest, disclosure })
export const snapshot = edition.extend({
  application: z.uuid(),
  revision: number,
  permission,
  evidence: z.string(),
  digest,
  preview: digest,
  previous: edition.nullable(),
  missing: z.array(z.enum(['permission', 'evidence', 'source', 'body', 'unavailable', 'changed'])),
  advice: z.array(opinion.extend({ submission: number, version: number, at: stamp })),
})
export type Edition = z.infer<typeof edition>
export type Snapshot = z.infer<typeof snapshot>
export type Opinion = z.infer<typeof opinion>
