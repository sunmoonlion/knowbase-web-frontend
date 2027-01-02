import { z } from 'zod'

export const verificationReference =
  /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\.[1-9]\d{0,8}\.(?:0|[1-9]\d?|1\d{2})$/i
const time = z.iso.datetime({ offset: true })
const positive = z.number().int().positive()
const seconds = z.number().int().nonnegative().nullable()
const hash = z.string().regex(/^[0-9a-f]{64}$/)
const mode = z.enum(['fixed', 'latest', 'as_of', 'subscription'])
const cycle = z.object({
  subscription: z.uuid(),
  number: z.uuid(),
  delivery_revision: positive,
  member: z.uuid(),
})
const observation = z.object({
  source: z.string(),
  record: z.string(),
  revision: positive,
  proof: z.enum(['history', 'snapshot', 'manifest', 'sequence']),
  changes: z.array(z.enum(['release', 'effective', 'correction', 'withdrawal', 'expiry'])),
  checked: time,
  since: time.nullable(),
  through: time.nullable(),
  disclosed: time.nullable(),
  discovered: time.nullable(),
  obtained: time.nullable(),
  effective: time.nullable(),
  withdrawn: time.nullable(),
  expires: time.nullable(),
  initial: z.boolean().nullable(),
  gap: z.string().nullable(),
})
const finding = z.object({
  mode,
  state: z.enum(['satisfied', 'unverified', 'other']),
  reason: z.string(),
  at: time.nullable(),
  rule: positive.nullable(),
  publication: z.string().nullable(),
  revision: z.string().nullable(),
  through: time.nullable(),
  expires: time.nullable(),
  lag_seconds: seconds,
  observations: z.array(observation),
  cycle: cycle.nullable(),
})
const reference = z.object({
  reference: z.string().regex(verificationReference),
  app: z.enum(['knowbench', 'knowlab']),
  name: z.string(),
  created_at: time,
  status: z.enum([
    'resolved',
    'unverified',
    'awaiting_reading',
    'ambiguous',
    'unusable',
    'to_confirm',
    'not_collectable',
    'waiting',
  ]),
  reason: z.string().nullable(),
})
export const verificationPage = z.object({
  material_id: z.uuid(),
  version_no: positive,
  page: positive,
  entries: z.array(reference).max(10),
  more: z.boolean(),
})
export const verificationDetail = reference.extend({
  task_ref: z.string().nullable(),
  need_key: z.string(),
  reading: z.string(),
  subject: z.string().nullable(),
  start: z.iso.date().nullable(),
  end: z.iso.date().nullable(),
  topics: z.array(z.string()),
  industry: z.string().nullable(),
  classification_revision: positive.nullable(),
  codes: z.array(z.string()),
  selection: z
    .object({
      mode,
      at: time.nullable(),
      max_age_seconds: seconds,
      cycle: cycle.nullable(),
      initial_only: z.boolean(),
      sources: z.array(z.string()),
      fixed: z.object({ material_id: z.uuid(), version_no: positive, sha256: hash }).nullable(),
    })
    .nullable(),
  editions: z.array(
    z.object({
      progress: z
        .object({
          state: z.enum([
            'missing',
            'checking',
            'ready',
            'review',
            'failed',
            'withdrawn',
            'unsupported',
          ]),
          rule: z.string().nullable(),
          reason: z.enum(['evidence', 'balance', 'mapping', 'fields', 'source']).nullable(),
          missing: z.array(z.string()),
        })
        .nullable(),
      in_library: z.boolean(),
      material_id: z.uuid(),
      name: z.string(),
      version_no: positive,
      sha256: hash,
      disclosed_on: z.iso.date().nullable(),
      rendition_no: positive.nullable(),
      rendition_sha256: hash.nullable(),
      finding: finding.nullable(),
      prior: finding.nullable(),
    }),
  ),
})
export type Verification = z.infer<typeof verificationDetail>
export type Finding = z.infer<typeof finding>
export type References = z.infer<typeof verificationPage>
