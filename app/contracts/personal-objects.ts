import { z } from 'zod'
import { code, count, date, digest, id, interval, label, records, name } from './object-view'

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
const node = records.shape.items.element.extend({ entity: label, domain: code.nullable() })
export const directory = records.extend({ items: node.array(), entities: label.array() })
export const personalProfile = node
  .extend({ names: name.array() })
  .refine((n) =>
    n.domain
      ? n.names.length > 0
      : n.names.length === 0 && n.namespace === 'personal' && n.identifier === n.identity,
  )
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
const predicate = z.strictObject({
  domain: code,
  rule: id,
  predicate: code,
  label,
  zone: label,
  source: code,
  target: code,
  source_label: label,
  target_label: label,
  exclusive: z.boolean(),
  since: date,
  until: date.nullable(),
})
export const predicates = predicate.array()
export type Predicate = z.infer<typeof predicate>
export type Direction = Pick<Predicate, 'rule' | 'predicate'> & { side: 'source' | 'target' }
const role = z.enum(['about', 'mentions', 'source'])
export const receipt = z.strictObject({
  operation: id,
  candidate: id,
  action: z.enum(['link', 'create', 'connect', 'defer', 'exclude', 'unlink']),
  revision: count.positive(),
  recorded: date,
})
const citation = z.strictObject({
  pair: z.strictObject({ left: label, right: label }).optional(),
  work: id,
  position: count.max(23),
  read: id,
  reading: id,
  edition: count.positive(),
  line: count.positive().max(100000),
  text: z.string().min(1).max(16000),
})
export type Citation = z.infer<typeof citation>
const entry = z
  .strictObject({
    connection: predicate.extend({ origin: object }).optional(),
    reason: z.string().min(1).max(500).optional(),
    sheet,
    candidate: id,
    digest,
    revision: count,
    state: z.enum(['conflict', 'automatic', 'pending', 'linked', 'excluded', 'removed', 'changed']),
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
  .refine((row) => {
    const directed = !!row.clue.citation?.pair
    if (directed !== (row.clue.field === 'relation')) return false
    if (row.connection)
      return (
        directed &&
        !!row.term &&
        !!row.target &&
        !row.role &&
        row.connection.origin.identity !== row.target.identity &&
        (row.state === 'linked' || row.state === 'conflict')
      )
    return (
      row.state !== 'conflict' && (!directed || (!row.target && !row.term && !row.clue.suggestion))
    )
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
type Ref = Pick<Identity, 'identity' | 'authority' | 'domain'>
export type Choice =
  | ({ action: 'connect'; source: Ref; target: Ref; term: z.infer<typeof interval> } & Pick<
      Predicate,
      'domain' | 'rule' | 'predicate'
    >)
  | ({ action: 'link'; target: Ref } & Description)
  | ({ action: 'create'; label: string; entity: string } & Description)
  | { action: 'defer' | 'exclude' | 'unlink' }
export type Decision = Pick<Sheet, 'material' | 'version' | 'digest'> & {
  reason?: string
  expected: number
  candidate: string | null
} & Choice
