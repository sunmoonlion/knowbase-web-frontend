import { z } from 'zod'

const hash = z.string().regex(/^[0-9a-f]{64}$/)
const amount = z.string().regex(/^(0|[1-9]\d{0,11})(\.\d{1,6})?$/)
const index = z.int().positive()
const range = z.object({ first: index, last: index })
const selection = range.extend({ material: z.uuid(), version: index, original: hash })
const automatic = range.extend({ source: z.literal('upload'), material: z.uuid().nullable() })
const pin = selection.extend({
  head: index,
  reading: z.uuid(),
  edition: index,
  digest: hash,
  excerpt: hash,
})
const pricing = z.object({
  currency: z.literal('CNY'),
  provider: z.string(),
  model: z.string(),
  maximum: amount,
})
const offer = pricing.extend({
  role: z.literal('executor'),
  version: z.string(),
  connection: z.string(),
  basis: hash,
  payer: z.literal('personal_external'),
  estimate: amount,
  destination: z.string(),
  price_as_of: z.string(),
})
export const organizationPreview = z.object({
  terms: selection.or(automatic),
  offer,
  basis: hash,
  pin: pin.nullable(),
  excerpt: z.string().nullable(),
})
const proposal = z.object({
  kind: z.enum(['entity', 'summary', 'topic', 'relation']),
  value: z.string(),
  line: index,
  left: z.string().nullable(),
  right: z.string().nullable(),
})
const ordinal = z.int().nonnegative()
export const organizationBill = pricing
  .pick({ currency: true })
  .extend({ billing_reference: z.uuid() })
const usage = pricing
  .extend({
    revision: ordinal,
    operation_id: z.uuid(),
    task_id: z.uuid(),
    attempt_id: z.uuid().nullable(),
    billing_reference: organizationBill.shape.billing_reference.nullable(),
    meter: z.enum(['not_called', 'pending', 'measured']),
    estimated: amount.nullable(),
    tokens: z.object({ total: ordinal }).nullable(),
    request_time: z.iso.datetime({ offset: true }),
  })
  .refine((u) =>
    u.meter === 'measured'
      ? !!u.attempt_id &&
        !!u.tokens &&
        u.estimated !== null &&
        (!u.billing_reference || u.billing_reference === u.attempt_id)
      : !u.billing_reference && !u.tokens && u.estimated === null,
  )
const work = z
  .object({
    id: z.uuid(),
    material: z.uuid(),
    name: z.string().nullable(),
    version: index,
    created: z.iso.datetime({ offset: true }),
    setting: index.nullable(),
    task: z.uuid().nullable(),
    read_id: z.uuid().nullable(),
    held: amount,
    state: z.enum([
      'waiting',
      'queued',
      'sent',
      'pending',
      'unconfirmed',
      'paused',
      'failed',
      'ready',
      'stopped',
    ]),
    reason: z.string().nullable(),
    withdrawn: z.boolean(),
    pin: pin.nullable(),
    price: offer.nullable(),
    result: usage.nullable(),
    candidates: z
      .object({ items: z.array(proposal).max(24), missing: z.array(z.string()).max(10) })
      .nullable(),
    revision: ordinal.nullable(),
    current: z.boolean(),
    evidence: z.record(z.string(), z.string()),
    decisions: z.array(z.object({ position: ordinal, adopted: proposal.nullable() })),
  })
  .refine((w) => {
    if (w.pin && (w.pin.material !== w.material || w.pin.version !== w.version)) return false
    if (
      w.result &&
      (w.result.operation_id !== w.id ||
        w.result.task_id !== w.task ||
        w.result.revision !== (w.setting ?? 0))
    )
      return false
    if (!w.candidates) return !w.decisions.length && !Object.keys(w.evidence).length
    const items = w.candidates.items,
      p = w.pin
    return (
      w.state === 'ready' &&
      !w.withdrawn &&
      w.result?.meter === 'measured' &&
      !!p &&
      !!w.read_id &&
      w.revision !== null &&
      items.every((x) => x.line >= p.first && x.line <= p.last && !!w.evidence[x.line]) &&
      w.decisions.every(
        (d) =>
          d.position < items.length &&
          (!d.adopted ||
            (d.adopted.line === items[d.position]?.line &&
              d.adopted.kind === items[d.position]?.kind)),
      )
    )
  })
export const organizationHistory = z.object({
  automatic: z
    .object({
      scope: automatic,
      since: z.iso.datetime({ offset: true }),
      price: offer,
      held: amount,
      ceiling: amount,
    })
    .nullable(),
  revision: ordinal,
  orders: z.array(work).max(20),
  more: z.boolean(),
})
export const organizationReceipt = z
  .object({
    operation: z.uuid(),
    action: z.enum(['enable', 'disable', 'manual', 'withdraw', 'adopt', 'edit', 'discard']),
    work: z.uuid().nullable(),
    position: ordinal.nullable(),
    revision: ordinal,
    at: z.iso.datetime({ offset: true }),
  })
  .refine((r) =>
    r.action === 'manual'
      ? r.work === r.operation
      : (r.work === null) === (r.action === 'enable' || r.action === 'disable'),
  )
export type Preview = z.infer<typeof organizationPreview>
export type Terms = Preview['terms']
export type Overview = z.infer<typeof organizationHistory>
export type Work = z.infer<typeof work>
export type Receipt = z.infer<typeof organizationReceipt>
export type Proposal = z.infer<typeof proposal>
type Chosen = { work: string; position: number; revision: number }
type Budget = { basis: string; ceiling: string }
export type Decision =
  | ({ action: 'manual'; selection: z.infer<typeof selection> } & Budget)
  | ({ action: 'enable'; scope: z.infer<typeof automatic>; revision: number } & Budget)
  | { action: 'disable'; revision: number }
  | { action: 'withdraw'; work: string }
  | ({ action: 'adopt' | 'discard' } & Chosen)
  | ({ action: 'edit'; replacement: Proposal } & Chosen)
