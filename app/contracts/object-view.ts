import { z } from 'zod'

export const code = z.string().regex(/^[a-z][a-z0-9_]{0,47}$/)
export const date = z.iso.datetime({ offset: true })
export const label = z.string().trim().min(1).max(200)
export const count = z.number().int().nonnegative()
export const id = z.uuid()
export const digest = z.string().regex(/^[a-f0-9]{64}$/)
export const edition = z.strictObject({ edition: id, version: count.positive() })
export const precision = z.enum(['year', 'month', 'day', 'instant'])
export const endings = z.enum(['known', 'ongoing', 'unknown'])
export const interval = z.strictObject({
  since: date,
  until: date.nullable(),
  precision,
  ending: endings,
})
export const area = z.strictObject({
  domain: code,
  entities: z.strictObject({ code, name: label }).array(),
})
export const named = z.strictObject({ label, identifier: label, namespace: code })
const hit = named.extend({
  identity: id,
  entity: code,
  updated: date,
  revision: digest,
  relations: count,
})
const next_cursor = z.string().max(80).nullable()
export const records = z.strictObject({ items: hit.array(), next_cursor })
export const name = interval.extend({
  ...named.shape,
  ...edition.shape,
  material: id,
  reliable: z.boolean(),
  zone: label,
  field: label,
  recorded: date,
})
export const profile = hit.extend({ names: name.array().min(1) })

export const scalar = z.strictObject({
  kind: z.enum(['text', 'number', 'date', 'boolean']),
  value: label,
})
export const statement = interval.extend({
  rule: id,
  subject: id,
  predicate: code,
  target: id.nullable(),
  value: scalar.nullable(),
  fact: id.nullable(),
})
export const published = statement.extend({
  zone: label,
  assertion: id,
  revision: count.positive(),
  caption: label,
  subject_name: named,
  target_name: named.nullable(),
  updated: date,
  basis: count,
})
export const connections = z.strictObject({ items: published.array(), next_cursor })
export const fact = z.strictObject({
  fact: id,
  line: count.positive(),
  rule: z.string(),
  code: z.string(),
  period: z.iso.date(),
  duration: z.string(),
  unit: z.string(),
  currency: z.string(),
  amount: z.string(),
  consolidation: z.string(),
})
export const field = z.enum(['original', 'text', 'pages', 'table'])
export const position = z.strictObject({
  arrival: id,
  edition: id,
  field,
  pin: id,
  part: count,
  line: count.positive(),
  digest,
})
export const citation = position.extend({
  id,
  version: count.positive(),
  material: id,
  evidence: label,
  channel: label,
  recorded: date,
})
export const explanation = published.extend({
  evidence: citation.array().min(1),
  standard: fact.nullable(),
  digest,
})
export const excerpt = z.strictObject({
  operation: id,
  domain: code,
  assertion: id,
  support: id,
  ...edition.shape,
  recorded: date,
  content: z.string().nullable(),
})
export type Area = z.infer<typeof area>
export type Endpoint = z.infer<typeof named>
export type Hit = z.infer<typeof hit>
export type Profile = z.infer<typeof profile>
export type Published = z.infer<typeof published>
export type Period = z.infer<typeof interval>
export type Fact = z.infer<typeof fact>
export type Citation = z.infer<typeof citation>
export type Explanation = z.infer<typeof explanation>
export type Excerpt = z.infer<typeof excerpt>
export type Statement = z.infer<typeof statement>
export type Position = z.infer<typeof position>
export type Field = z.infer<typeof field>
