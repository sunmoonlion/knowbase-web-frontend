import { z } from 'zod'
import { code, count, date, digest, id, interval, label } from './object-view'

const object = z.strictObject({
  identity: id,
  authority: id,
  domain: code.nullable(),
  zone: label,
  entity: label,
  label,
  identifier: label.nullable(),
  namespace: code.nullable(),
  term: interval.nullable(),
})
const next_cursor = z.string().max(80).nullable()
export const choices = z.strictObject({ items: object.array(), next_cursor })
const sheet = z.strictObject({
  material: id,
  version: count.positive(),
  edition: id,
  holding: id,
  title: label,
  disclosed: z.iso.date().nullable(),
  updated: date,
  digest,
})
const role = z.enum(['about', 'mentions', 'source'])
export const receipt = z.strictObject({
  operation: id,
  candidate: id,
  action: z.enum(['link', 'create', 'defer', 'exclude', 'unlink']),
  revision: count.positive(),
  recorded: date,
})
const citation = z.strictObject({
  work: id,
  position: count.max(23),
  read: id,
  reading: id,
  edition: count.positive(),
  line: count.positive().max(100000),
  text: z.string().min(1).max(16000),
})
export type Citation = z.infer<typeof citation>
const entry = z.strictObject({
  reason: z.string().min(1).max(500).optional(),
  sheet,
  candidate: id,
  digest,
  revision: count,
  state: z.enum(['automatic', 'pending', 'linked', 'excluded', 'removed', 'changed']),
  clue: z.strictObject({
    citation: citation.optional(),
    field: label,
    value: label,
    rule: id.nullable(),
    suggestion: object.nullable(),
    period_start: z.iso.date().nullable(),
    period_end: z.iso.date().nullable(),
    term: interval.nullable(),
  }),
  target: object.nullable(),
  term: interval.nullable(),
  role: role.nullable(),
  last: receipt.nullable(),
})
export const personal = z.strictObject({
  sheet: sheet.nullable(),
  items: entry.array(),
  next_cursor,
})
export type Association = z.infer<typeof entry>
export type Sheet = z.infer<typeof sheet>
export type Identity = z.infer<typeof object>
export type Resolution = z.infer<typeof receipt>
export type Role = z.infer<typeof role>
type Description = { role: Role; term: z.infer<typeof interval> }
export type Choice =
  | ({ action: 'link'; target: Pick<Identity, 'identity' | 'authority' | 'domain'> } & Description)
  | ({ action: 'create'; label: string; entity: string } & Description)
  | { action: 'defer' | 'exclude' | 'unlink' }
export type Decision = Pick<Sheet, 'material' | 'version' | 'digest'> & {
  reason?: string
  expected: number
  candidate: string | null
} & Choice
