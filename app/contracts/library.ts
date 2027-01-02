import { organizationBill } from './organization'
import { shareReading, sharedPin } from './sharing'
import { z } from 'zod'
import { specialtyVocabulary, methodAssignmentSchema } from './specialty'

// knowbase web端自家的资料库接口（后端 /api/web/v1/library，SDD 0044）。
// 样子照后端 app/interfaces/schemas/user_library.py、web_library.py；答复一律过 zod。
// 分类、用途、许可这类值后端以后可能加，这里收字符串，不写死成枚举（0044 第 2.1 节）。

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const isoDateTime = z.string().min(10)

export const descriptionSchema = z.object({
  subject: z.string().nullable(),
  doc_type: z.string().nullable(),
  doc_class: z.string().nullable().optional(),
  period_start: isoDate.nullable(),
  period_end: isoDate.nullable(),
  disclosed_on: isoDate.nullable(),
  data_format: z.string().nullable(),
  edition: z.string(),
  topics: z.array(z.string()),
  industry: z.string().nullable(),
  classification_revision: z.number().int().positive().nullable(),
  service_industries: z.array(z.string()),
  specialties: z.array(z.string()),
  language: z.string().nullable(),
  attributes: z.record(z.string(), z.union([z.string(), z.array(z.string())])),
  status: z.string(),
  vocab_version: z.number(),
  resolvable: z.boolean(),
})

export const processingSchema = z.object({
  kind: z.enum(['text', 'pages', 'table']),
  rule: z.string().min(1),
  status: z.enum([
    'available',
    'queued',
    'unconfirmed',
    'ready',
    'failed',
    'withdrawn',
    'restricted',
  ]),
  operation: z.uuid().nullable(),
  updated_at: isoDateTime.nullable(),
  rendition_no: z.number().int().positive().nullable(),
  quote: z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .nullable(),
  fee_minor: z.literal(0).nullable(),
  reason: z.string().nullable(),
  can_withdraw: z.boolean(),
})
export type ProcessingItem = z.infer<typeof processingSchema>

export const versionSchema = z.object({
  version_no: z.number().int(),
  sha256: z.string(),
  size_bytes: z.number().int(),
  media_type: z.string(),
  created_at: isoDateTime,
})

export const sourcePageSchema = z.object({
  corrected: z.boolean(),
  more: z.boolean(),
  sources: z.array(
    z.object({
      channel: z.string().nullable(),
      issuer: z.string().nullable(),
      policy: z.string().min(1),
      related: z
        .strictObject({
          kind: z.enum(['erratum', 'replaces']),
          publication: z.string().min(1),
          revision: z.string().min(1),
          edition: z.string().min(1),
        })
        .nullable(),
      publication: z.string().nullable(),
      revision: z.string().nullable(),
      received: isoDateTime,
      decision: z.enum(['new', 'correction', 'forward', 'legacy']),
    }),
  ),
})

export const conversionSchema = z.object({
  source: z.string().uuid(),
  version: z.number().int().positive(),
  maximum: z.enum(['self', 'via_expert', 'sale']),
  saved: z.boolean(),
  available: z.array(z.string().uuid()),
})

export const comparisonSchema = z.object({
  material_id: z.string().min(1),
  version: z.number().int().positive(),
  revision: z.number().int().nonnegative(),
  digest: z.string().regex(/^[a-f0-9]{64}$/),
  differences: z.array(
    z.object({
      field: z.enum([
        'doc_type',
        'subject',
        'period_start',
        'period_end',
        'edition',
        'disclosed_on',
      ]),
      before: z.string().nullable(),
      after: z.string().nullable(),
    }),
  ),
  uses: z.number().int().nonnegative(),
  facts: z.number().int().nonnegative(),
  rule: z.string().nullable(),
  blocked: z.enum(['origin', 'facts']).nullable(),
})
export type Comparison = z.infer<typeof comparisonSchema>

export const descriptionReceiptSchema = comparisonSchema.extend({
  operation: z.uuid(),
  revision: z.number().int().positive(),
  reason: z.string().nullable(),
  confirmed: z.boolean(),
  blocked: z.null(),
  decided_at: z.iso.datetime({ offset: true }),
})

export const entrySchema = z.object({
  description_revision: z.number().int().nonnegative().nullable(),
  holding_id: z.string().uuid(),
  visible_version_count: z.number().int().positive(),
  ready_readings: z.array(z.enum(['text', 'pages', 'table'])),
  category: z.string(),
  material: z.object({
    material_id: z.string(),
    name: z.string(),
    mine: z.boolean(),
    content_origin: z.string(),
    license: z.string(),
    description: descriptionSchema,
    current_version: z.number().int(),
    created_at: isoDateTime,
    deleted: z.boolean(),
    provenance: z.record(z.string(), z.unknown()).nullable().optional(),
  }),
  holding: z.object({
    basis: z.string(),
    license: z.string(),
    version_no: z.number().int().nullable(),
  }),
  version: versionSchema,
  shown: z.array(z.string()),
})

const count = z.number().int().nonnegative()
export const shelfPageSchema = z
  .object({
    items: z.array(entrySchema).max(50),
    total: count,
    overall: count,
    basis_counts: z.record(z.string(), count),
    years: z.array(z.number().int()),
    unconfirmed: count,
    classification_pending: count,
    next_cursor: z.string().min(1).nullable(),
  })
  .refine(
    ({ items, total, overall, classification_pending }) =>
      total + classification_pending <= overall &&
      items.length <= total &&
      new Set(items.map((item) => item.material.material_id)).size === items.length,
  )

export const usageSchema = z.object({
  bytes_used: z.number().int(),
  quota_bytes: z.number().int(),
  max_item_bytes: z.number().int(),
  accepted: z.array(z.string()),
})

export const branchesSchema = z.strictObject({
  revision: z.int().positive(),
  services: z.record(z.string(), z.array(z.string())),
})

export const vocabularySchema = specialtyVocabulary.extend({
  version: z.number().int(),
  doc_classes: z.record(z.string(), z.object({ name: z.string(), publisher: z.string() })),
  doc_types: z.record(z.string(), z.object({ name: z.string(), class: z.string() })),
  editions: z.record(z.string(), z.string()),
  topics: z.record(z.string(), z.string()),
  languages: z.record(z.string(), z.string()),
  attributes: z.array(
    z.object({
      code: z.string().regex(/^[a-z][a-z0-9_]{0,39}$/),
      label: z.string().min(1),
      applies_to: z.string().min(1),
      required: z.boolean(),
      when: z.object({ field: z.string(), value: z.string() }).nullable(),
      operator: z.enum(['equal', 'includes', 'substring']),
      max_items: z.number().int().positive(),
      max_text: z.number().int().positive(),
      choices: z.array(z.object({ code: z.string(), label: z.string() })),
    }),
  ),
  formats: z.record(z.string(), z.string()),
  subject_kinds: z.array(z.string()),
  periodic: z.record(z.string(), z.object({ period_end: z.string(), deadline: z.string() })),
})

export const recognitionSchema = z.object({
  description: descriptionSchema.omit({
    service_industries: true,
    specialties: true,
    status: true,
    vocab_version: true,
    resolvable: true,
  }),
  fields: z.array(z.string()),
  rules_version: z.number().int(),
  read_first_page: z.boolean(),
})

const indexStatus = z.enum(['pending', 'ready', 'unconfirmed', 'failed', 'unavailable'])
export const renditionSchema = z
  .object({
    indexes: z.partialRecord(z.enum(['web', 'evidence']), indexStatus),
    current: z.boolean(),
    kind: z.string(),
    rendition_no: z.number().int(),
    processor: z.string(),
    processor_version: z.string(),
    status: z.string(),
    sha256: z.string().nullable(),
    detail: z.record(z.string(), z.unknown()),
    created_at: isoDateTime,
    ready_at: isoDateTime.nullable(),
  })
  .refine((r) =>
    r.kind === 'text' && r.current
      ? !!r.indexes.web && !!r.indexes.evidence
      : Object.keys(r.indexes).length === 0,
  )

export const useSchema = z.object({
  use: z.string(),
  created_at: isoDateTime,
  created_via: z.string(),
  version_no: z.number().int().nullable(),
  material_id: z.string().nullable().optional(),
})

export const historyEntrySchema = z.object({
  operation: z.uuid().nullable(),
  at: isoDateTime,
  what: z.string(),
  before: z.record(z.string(), z.unknown()),
  after: z.record(z.string(), z.unknown()),
})

const rowIndex = z.number().int().positive()
const position = z.number().int().nonnegative()
const readingPin = z.object({
  kind: z.enum(['text', 'pages']),
  rendition_no: rowIndex,
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
})
export type ReadingPin = z.infer<typeof readingPin>
const tablePin = readingPin.extend({ kind: z.literal('table') })
export type TablePin = z.infer<typeof tablePin>
export type TableWindow = {
  layer: 'raw' | 'standard'
  field: string
  period_from: string | null
  period_to: string | null
  order: 'number' | 'field' | 'period' | 'value'
  descending: boolean
  source_of: string | null
  cursor: string | null
}
const factRow = z.object({
  id: z.uuid(),
  number: rowIndex,
  label: z.string(),
  code: z.string().nullable(),
  value: z
    .string()
    .regex(/^-?[0-9]+(?:[.][0-9]+)?$/)
    .nullable(),
  unit: z.string().nullable(),
  currency: z.string(),
  period_end: isoDate.nullable(),
  duration: z.string().nullable(),
  consolidation: z.string().nullable(),
  page: z.number().int().nullable(),
  row_no: z.number().int().nullable(),
  statement_label: z.string().nullable(),
  sheet: z.string().nullable(),
  cell: z.string().nullable(),
  rule: z.string().nullable(),
  chart_version: position.nullable(),
  meaning: z
    .object({
      available: z.boolean(),
      name: z.string().nullable(),
      revision: rowIndex.nullable(),
      pin: z
        .object({
          version: z.uuid(),
          publication: z.uuid(),
          digest: z.string().regex(/^[a-f0-9]{64}$/),
          role: z.uuid(),
          dimensions: z.array(
            z.object({
              axis: z.uuid(),
              field: z.enum(['consolidation', 'currency', 'duration', 'unit']),
              value: z.string(),
            }),
          ),
        })
        .nullable(),
    })
    .nullable(),
  unit_verified: z.boolean(),
  unit_source: z
    .enum(['row', 'statement_page', 'above_title', 'declared_elsewhere', 'missing', 'conflict'])
    .nullable(),
  mapping_issue: z
    .enum([
      'currency',
      'period',
      'scope',
      'source',
      'unit',
      'position',
      'ambiguous',
      'meaning',
      'unmapped',
      'range',
    ])
    .nullable(),
  label_parts: z.array(z.tuple([rowIndex, rowIndex, z.string()])).max(3),
})
export const tablePageSchema = z
  .object({
    read_id: z.uuid(),
    holding_id: z.uuid(),
    version_no: rowIndex,
    sha256: z.string(),
    rendition_no: rowIndex,
    table_sha256: z.string(),
    processor_version: z.string(),
    quality_passed: z.boolean().nullable(),
    checks: z.array(
      z.object({
        check: z.enum([
          'assets_equal_liabilities_plus_equity',
          'assets_equal_liabilities_and_equity',
        ]),
        period_end: isoDate,
        consolidation: z.enum(['parent', 'consolidated']),
        passed: z.boolean().nullable(),
        diff: z.string().nullable(),
        missing: z.array(z.string()),
        issues: z.array(z.enum(['currency', 'scope', 'period', 'unit', 'source'])),
        rows: z.record(z.string(), z.array(rowIndex)),
      }),
    ),
    layer: z.enum(['raw', 'standard']),
    source_of: z.uuid().nullable(),
    rows: z.array(factRow).max(50),
    offset: position,
    scanned: position,
    total: position,
    next_cursor: z.string().min(1).nullable(),
  })
  .refine(
    (p) =>
      p.scanned >= p.total &&
      p.offset + p.rows.length <= p.total &&
      !!p.next_cursor === p.offset + p.rows.length < p.total &&
      new Set(p.rows.map((row) => row.id)).size === p.rows.length &&
      new Set(p.rows.map((row) => row.number)).size === p.rows.length &&
      p.rows.every(
        (row) =>
          row.number <= p.scanned &&
          (p.layer === 'raw'
            ? row.code === null && row.meaning === null
            : !!row.code && !!row.rule),
      ),
  )
export type TableRow = z.infer<typeof factRow>

const source = z.object({
  rendition: readingPin.nullish(),
  kind: z.enum(['lines', 'table', 'pages']),
  sheet: position,
  scanned: position,
})
const observation = z.string().datetime({ offset: true })
const member = z.object({
  id: z.string().uuid(),
  fact: z.string().uuid(),
  observed_at: observation,
  empty: z.boolean(),
  corrected: z.boolean(),
})
export const readingPageSchema = source.extend({
  members: z
    .object({
      value_column: position,
      unit_column: position,
      kind: z.string().min(1),
      label: z.string().min(1),
      policy: z.string().min(1),
      digest: z.string().regex(/^[a-f0-9]{64}$/),
      total: rowIndex,
      empty: position,
      omitted: position,
      first: observation,
      last: observation,
    })
    .or(z.literal('pending'))
    .optional(),
  read_id: z.string().uuid(),
  offset: position,
  version_no: rowIndex,
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  sheets: z.array(z.string()).min(1).max(50),
  columns: z.array(z.string()).max(200),
  rows: z
    .array(
      z.object({
        number: rowIndex,
        member: member.optional(),
        values: z.array(z.string().nullable()).max(200),
      }),
    )
    .max(50),
  total: position,
})
export const readingReceiptSchema = z.object({
  operation: z.string().uuid(),
  reference: z.string().uuid(),
  expires_at: z.string().datetime({ offset: true }),
  withdrawn_at: z.string().datetime({ offset: true }).nullable(),
})
export type ReadingReceipt = z.infer<typeof readingReceiptSchema>
export type OfferInput = {
  read_id: string
  row_id?: string
  number: number
  start?: number
  end?: number
  purpose: 'chat' | 'work' | 'expert'
}
export type ReadingPage = z.infer<typeof readingPageSchema>
export type ReadWindow = {
  search_id?: string
  seek?: number
  rendition?: ReadingPin
  sheet: number
  term: string
  field: number | null
  sort: number | null
  descending: boolean
  offset: number
  limit: number
}

const markKey = z.object({ mark_id: z.string().uuid(), revision: rowIndex })
const markKind = z.enum(['position', 'bookmark', 'highlight'])
export const markReceiptSchema = markKey.extend({
  operation: z.string().uuid(),
  action: z.union([markKind, z.enum(['edit', 'remove'])]),
  item_id: z.string().uuid(),
  version_no: rowIndex,
})
export const marksSchema = markKey
  .extend({
    kind: markKind,
    sha256: z.string().regex(/^[0-9a-f]{64}$/),
    rendition: readingPin.nullable(),
    sheet: position,
    number: rowIndex,
    start: position.nullable(),
    end: rowIndex.nullable(),
    note: z.string(),
  })
  .refine((m) =>
    m.kind === 'highlight'
      ? m.start !== null && m.end !== null && m.start < m.end
      : m.start === null && m.end === null && !m.note,
  )
  .array()
export type ReadingMark = z.infer<typeof marksSchema>[number]
export type MarkReceipt = z.infer<typeof markReceiptSchema>
export type MarkChange = { expected: number } & (
  | { action: 'bookmark' | 'position'; read_id: string; number: number }
  | {
      action: 'highlight'
      read_id: string
      number: number
      start: number
      end: number
      note: string
    }
  | { action: 'edit'; mark_id: string; note: string }
  | { action: 'remove'; mark_id: string }
)
const correctionLink = {
  event: z.uuid(),
  material_id: z.uuid(),
  version_no: rowIndex,
  holding_id: z.uuid().nullable(),
}
export const correctionSchema = z.discriminatedUnion('kind', [
  z
    .strictObject({
      ...correctionLink,
      kind: z.literal('table'),
      read_id: z.uuid(),
      previous: rowIndex,
      replacement: rowIndex.nullable(),
      current: rowIndex.nullable(),
    })
    .refine((r) => r.previous !== r.replacement),
  z
    .strictObject({
      ...correctionLink,
      kind: z.literal('publication'),
      read_id: z.uuid().nullable(),
      revised: z.strictObject({ version_no: rowIndex, holding_id: z.uuid() }).nullable(),
    })
    .refine(
      (r) =>
        !!r.read_id !== !!r.holding_id &&
        (!r.revised ||
          (r.revised.version_no === r.version_no + 1 && r.revised.holding_id !== r.holding_id)),
    ),
])
export type Correction = z.infer<typeof correctionSchema>

const readRange = source.extend({
  returned: z.array(rowIndex).max(50),
  field: position.nullable(),
  filtered: z.boolean(),
})

const readReceipt = z.object({
  reading: readRange
    .or(
      z.object({
        kind: z.literal('sharing'),
        share: z.uuid(),
        revision: rowIndex,
        reading: shareReading,
        pin: sharedPin,
        delivery: z.enum(['read', 'download']),
        range: readRange.or(z.object({ kind: z.literal('original') })),
      }),
    )
    .or(
      z.object({
        kind: z.literal('facts'),
        layer: z.enum(['raw', 'standard']),
        rendition: tablePin,
        scanned: position,
        returned: z.array(rowIndex).max(50),
      }),
    )
    .or(
      z
        .object({
          kind: z.literal('passages'),
          rendition: readingPin,
          positions: z
            .array(
              z
                .object({
                  page: rowIndex.nullable(),
                  line: rowIndex.nullable(),
                  start: position,
                  end: rowIndex,
                })
                .refine(
                  (pos) => (pos.page === null) !== (pos.line === null) && pos.end > pos.start,
                ),
            )
            .min(1)
            .max(20),
        })
        .refine((p) =>
          p.positions.every((pos) => (pos.page !== null) === (p.rendition.kind === 'pages')),
        ),
    )
    .or(
      z.object({
        kind: z.literal('organization'),
        bill: organizationBill.nullable(),
        first: rowIndex,
        last: rowIndex,
        task: z.uuid(),
        operation: z.uuid(),
        rendition: readingPin,
      }),
    )
    .or(
      z.object({
        kind: z.literal('run_facts'),
        layer: z.enum(['raw', 'standard']),
        rendition: tablePin,
        ids: z.array(z.string().regex(/^(fact|raw):[a-f0-9-]{36}$/)).min(1),
      }),
    )
    .nullish(),
  receipt_id: z.uuid(),
  material_id: z.uuid(),
  at: isoDateTime,
  version_no: z.number().int().positive().nullable(),
  operation: z.enum([
    'owner-download',
    'content',
    'format',
    'purchase-copy',
    'rendition',
    'process',
  ]),
  app: z.string().nullable(),
  sha256: z.string(),
  reader_role: z.string().nullable(),
  mine: z.boolean(),
  grant_id: z.uuid().nullable(),
  revision: z.number().int().positive().nullable(),
  reference: z.string().nullable(),
  purpose: z.string().nullable(),
  process: z.string().nullable(),
  method_call_id: z.uuid().nullable(),
  function_call_id: z.string().nullable(),
})
export const readPageSchema = z.object({
  items: readReceipt.array(),
  next_before: z.uuid().nullable(),
})

export const impactSchema = z.object({
  other_holders: z.number().int(),
  market: z.boolean(),
  bound_experts: z.array(z.string()),
  frozen_experts: z.array(z.string()),
  active_grants: z.number().int(),
})

const destinations = z
  .array(z.enum(['knowbench', 'knowlab']))
  .max(2)
  .refine((v) => new Set(v).size === v.length)
export const preferenceSchema = z
  .object({
    revision: z.number().int().nonnegative(),
    operation_id: z.uuid().nullable(),
    decided_at: z.iso.datetime({ offset: true }).nullable(),
    upload: destinations,
    collected: destinations,
  })
  .refine((v) =>
    v.revision > 0
      ? !!v.decided_at
      : !v.operation_id && !v.decided_at && !v.upload.length && !v.collected.length,
  )

export const expertSchema = z.object({
  expert_id: z.string(),
  name: z.string(),
  latest_version: z.string().nullable(),
})

const platformConsentSchema = z.object({ app: z.string(), kind: z.string(), ref: z.string() })
export const authorizationKinds = [
  'display',
  'expert',
  'frozen',
  'market',
  'processing',
  'platform',
  'subscription',
  'run',
  'method',
  'holding',
  'held_tool',
  'held_expert',
  'sharing',
] as const
function heldKind(kind: (typeof authorizationKinds)[number]): MethodKind | null {
  return kind === 'held_tool' ? 'tool' : kind === 'held_expert' ? 'expert' : null
}
export function availableKind(
  kind: (typeof authorizationKinds)[number],
  received: boolean,
): boolean {
  return kind === 'sharing' || (kind === 'holding' || heldKind(kind) !== null) === received
}
export const authorizationStates = [
  'active',
  'scheduled',
  'expired',
  'ended',
  'unverified',
] as const
const optionalText = z.string().nullable()
const ordinal = z.number().int().positive()
const authorizationEntry = z.object({
  key: z.string().min(1),
  authorization_id: z.string().uuid(),
  kind: z.enum(authorizationKinds),
  state: z.enum(authorizationStates),
  name: optionalText,
  material_id: z.string().uuid().nullable(),
  version_no: ordinal.nullable(),
  app: optionalText,
  purpose: optionalText,
  reference: optionalText,
  basis: optionalText,
  revision: ordinal.nullable(),
  scope: optionalText,
  reader_role: optionalText,
  starts_at: isoDateTime.nullable(),
  renditions: z.array(z.object({ kind: z.string().min(1), revision: ordinal })),
  created_at: isoDateTime,
  expires_at: isoDateTime.nullable(),
  ended_at: isoDateTime.nullable(),
  operator_reads: z.number().int().nonnegative().nullable(),
  method: z
    .object({
      task_id: z.string().uuid(),
      path: z
        .array(
          z.object({
            call_id: z.string().uuid(),
            method_id: z.string().uuid(),
            definition_digest: z.string(),
            version: ordinal.nullable(),
          }),
        )
        .min(1),
      purpose: z.string(),
      material_id: z.string().uuid(),
      version_no: ordinal,
    })
    .nullable(),
})
const authorizationSchema = authorizationEntry
  .refine(
    (r) =>
      !heldKind(r.kind) ||
      (r.state === 'unverified' &&
        r.version_no !== null &&
        !r.material_id &&
        !r.method &&
        !r.purpose &&
        !r.scope &&
        !r.reader_role &&
        !r.renditions.length &&
        !r.expires_at &&
        !r.ended_at &&
        z.uuid().safeParse(r.reference).success &&
        ((r.app === 'knowlab' && r.basis === 'author') ||
          (r.app === 'knowmart' && r.basis === 'market'))),
  )
  .transform((r) => ({ ...r, held: heldKind(r.kind) }))
export const authorizationPageSchema = z.object({
  items: z.array(authorizationSchema),
  checked_at: isoDateTime,
  next_after: optionalText,
})
export type AuthorizationRow = z.infer<typeof authorizationSchema>

const affectedGrantSchema = z.object({
  grant_id: z.string().uuid(),
  revision: z.number().int().positive(),
  executor_app: z.string(),
  ref: z.string(),
  reader_role: z.string(),
  expires_at: isoDateTime,
})

const materialTargetSchema = z.object({
  material_id: z.string().uuid(),
  version_no: z.number().int().positive(),
})
const folderSchema = z.object({
  id: z.string().uuid(),
  parent: z.string().uuid().nullable(),
  name: z.string().min(1),
})
export const folderTreeSchema = z.object({ revision: count, items: z.array(folderSchema) })
const folderResultSchema = materialTargetSchema.extend({
  status: z.enum(['changed', 'unchanged', 'missing_source', 'unavailable']),
})
export const folderImpactSchema = z.object({
  subtree: z.array(z.string().uuid()),
  affected: count,
  unfiled: count,
  results: z.array(folderResultSchema),
  preview_id: z.string().uuid(),
})
export const folderReceiptSchema = folderImpactSchema.pick({ results: true }).extend({
  operation_id: z.string().uuid(),
  revision: count,
  selected: z.string().uuid().nullable(),
})
export type Folder = z.infer<typeof folderSchema>
export type FolderReceipt = z.infer<typeof folderReceiptSchema>
export type Organize = {
  revision: number
  action: 'create' | 'rename' | 'move' | 'delete' | 'add' | 'transfer' | 'remove'
  folder?: string
  destination?: string
  name?: string
  targets?: z.infer<typeof materialTargetSchema>[]
}

const displayRequestSchema = z.object({
  app: z.enum(['knowbench', 'knowlab']),
  visible: z.boolean(),
  targets: z.array(materialTargetSchema).min(1).max(200),
})
export const displayPreviewSchema = z
  .object({
    request: displayRequestSchema,
    preview_id: z.string().uuid(),
    checks: z.array(
      z
        .object({
          state: z.enum(['change', 'unchanged', 'unavailable']),
          revision: z.string().uuid().nullable(),
        })
        .refine((c) => (c.state === 'unavailable') === (c.revision === null)),
    ),
    unchanged_grants: affectedGrantSchema.array(),
  })
  .refine((d) => d.checks.length === d.request.targets.length)
export const displayReceiptSchema = z
  .object({
    operation_id: z.string().uuid(),
    request: displayRequestSchema,
    outcomes: z.array(z.enum(['changed', 'unchanged', 'unavailable', 'review', 'pending'])),
    accepted_at: isoDateTime,
  })
  .refine((d) => d.outcomes.length === d.request.targets.length)
export type DisplayRequest = z.infer<typeof displayRequestSchema>
export type DisplayPreview = z.infer<typeof displayPreviewSchema>
export type DisplayReceipt = z.infer<typeof displayReceiptSchema>

export const platformPreviewSchema = platformConsentSchema.extend({
  revision: z.string().uuid(),
  preview_id: z.string().uuid(),
  items: z.array(
    z.object({ material_id: z.string().uuid(), version_no: z.number().int().positive() }),
  ),
  stop: z.array(affectedGrantSchema),
  independent: z.array(affectedGrantSchema),
  released: z.number().int().nonnegative(),
  in_flight: z.number().int().nonnegative(),
})

export const platformReceiptSchema = z.object({
  operation_id: z.string().uuid(),
  preview: platformPreviewSchema,
  effective_at: isoDateTime,
  synced_at: isoDateTime.nullable(),
})

export type PlatformPreview = z.infer<typeof platformPreviewSchema>
export type PlatformReceipt = z.infer<typeof platformReceiptSchema>

export const subscriptionSchema = z.object({
  subscription_id: z.string(),
  revision: z.number().int(),
  by: z.string(),
  starts_on: isoDate,
  ends_on: isoDate,
  purpose: z.string(),
  subjects: z.array(z.string()),
  doc_types: z.array(z.string()),
  urls: z.array(z.string()),
  topic: z.string().nullable(),
  pick_each_round: z.boolean(),
  created_at: isoDateTime,
})

export type Description = z.infer<typeof descriptionSchema>
export type Entry = z.infer<typeof entrySchema>
export type Usage = z.infer<typeof usageSchema>
export type Vocabulary = z.infer<typeof vocabularySchema>
export type Recognition = z.infer<typeof recognitionSchema>
export type Version = z.infer<typeof versionSchema>
export type Rendition = z.infer<typeof renditionSchema>
export type Use = z.infer<typeof useSchema>
export type HistoryEntry = z.infer<typeof historyEntrySchema>
export type Impact = z.infer<typeof impactSchema>
export type DisplayPreference = z.infer<typeof preferenceSchema>
export type PreferenceDecision = Omit<DisplayPreference, 'operation_id' | 'decided_at'> & {
  operation_id: string
}
export type Expert = z.infer<typeof expertSchema>
export type PlatformConsent = z.infer<typeof platformConsentSchema>
export type Subscription = z.infer<typeof subscriptionSchema>

const methodSummary = z.object({
  classification: methodAssignmentSchema.nullable(),
  id: z.string().uuid(),
  method_id: z.string().uuid(),
  version: z.number().int().positive(),
  digest: z.string().regex(/^sha256:[0-9a-f]{64}$/),
  kind: z.enum(['tool', 'expert']),
  title: z.string().min(1),
  purpose: z.string().min(1),
  sources: z.array(z.enum(['author', 'market'])).min(1),
  conflict: z.boolean(),
  eligibility: z.literal('unverified'),
  updated_at: isoDateTime,
})
export const heldMethodSchema = methodSummary.extend({
  inputs: z.array(z.string()),
  outputs: z.array(z.string()),
  conditions: z.array(z.string()),
})
export const methodPageSchema = z.object({
  classification_pending: count,
  items: z.array(methodSummary),
  total: z.number().int().nonnegative(),
  next_cursor: z.string().min(1).nullable(),
})
export type MethodKind = z.infer<typeof methodSummary>['kind']

const favoriteLocator = z.object({
  material_id: z.uuid(),
  version_no: z.number().int().positive(),
  revision: z.number().int().positive(),
})
export const favoritePageSchema = z.object({
  items: z.array(
    favoriteLocator.extend({
      name: z.string(),
      public: z.boolean(),
      sources: z.array(
        z.object({
          holding_id: z.uuid(),
          version_no: z.number().int().positive(),
          basis: z.enum(['upload', 'collect', 'purchase', 'reference', 'output', 'convert']),
        }),
      ),
    }),
  ),
  more: z.boolean(),
})
export const removalSchema = favoriteLocator.extend({
  operation: z.uuid(),
  saved: z.literal(false),
})
export type Favorite = z.infer<typeof favoritePageSchema>['items'][number]
export type FavoriteRemoval = z.infer<typeof removalSchema>
