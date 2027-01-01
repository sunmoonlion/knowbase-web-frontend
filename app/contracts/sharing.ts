import { z } from 'zod'

const n = z.int().positive()
const time = z.iso.datetime({ offset: true })
export const digest = z.string().regex(/^[a-f0-9]{64}$/)
export const shareReading = z.enum(['original', 'text', 'pages', 'table'])
export const sharedPin = z.object({ revision: n, sha256: digest })
const pins = z.partialRecord(shareReading, sharedPin)
const readings = z
  .array(shareReading)
  .max(4)
  .refine((r) => new Set(r).size === r.length)
const terms = z
  .object({
    readings: readings.min(1),
    until: time,
    onward: z.boolean(),
    use: z.enum(['read', 'download']),
  })
  .refine((t) => t.use === 'read' || t.readings.includes('original'))
const own = z.object({ material: z.uuid(), version: n, holding: z.uuid() })
const prior = z.object({ authorization: z.uuid(), revision: n })
const impact = z.object({
  affected: z.int().nonnegative(),
  delivered: z.int().nonnegative(),
  downloads: z.int().nonnegative(),
  independent: z.boolean(),
})
const scope = {
  title: z.string().min(1),
  version: n,
  recipient: z.string().nullable(),
  terms: terms.nullable(),
  pins,
}
export const shareOffer = z.object({
  source: own,
  title: scope.title,
  readings: readings.min(1),
  original_readable: z.boolean(),
})
export const sharePreview = z.object({
  ...scope,
  previous: terms.nullable(),
  impact,
  preview: digest,
})
export const shareReceipt = prior
  .extend({
    operation: z.uuid(),
    action: z.enum(['share', 'narrow', 'withdraw']),
    at: time,
    terms: terms.nullable(),
    impact,
  })
  .refine(
    (r) =>
      (r.terms === null) === (r.action === 'withdraw') &&
      (r.revision === 1) === (r.action === 'share'),
  )
export const shareDetail = prior
  .extend({
    ...scope,
    direction: z.enum(['issued', 'received']),
    state: z.enum(['active', 'ended', 'expired', 'unverified']),
    material: z.uuid().nullable(),
    title: scope.title.nullable(),
    original_readable: z.boolean(),
    notice: z.enum(['queued', 'waiting', 'received', 'superseded', 'outdated']).nullable(),
    available: readings,
    latest: z.uuid().nullable(),
  })
  .refine((d) => {
    if (d.direction === 'received' && (d.latest || d.recipient || d.notice)) return false
    if (d.state !== 'active')
      return (
        !d.available.length &&
        (d.direction === 'issued' ||
          (!d.material && !d.title && !d.terms && !Object.keys(d.pins).length))
      )
    return (
      d.available.length > 0 &&
      !!d.title &&
      !!d.material &&
      !!d.terms &&
      d.available.every((k) => d.pins[k] && d.terms?.readings.includes(k))
    )
  })

export type Reading = z.infer<typeof shareReading>
export type Terms = z.infer<typeof terms>
export type Offer = z.infer<typeof shareOffer>
export type Preview = z.infer<typeof sharePreview>
export type Receipt = z.infer<typeof shareReceipt>
export type Detail = z.infer<typeof shareDetail>
type Prior = z.infer<typeof prior>
export type Decision =
  | { action: 'share'; recipient: string; terms: Terms; source: Offer['source'] | Prior }
  | ({ action: 'narrow'; terms: Terms } & Prior)
  | ({ action: 'withdraw' } & Prior)
