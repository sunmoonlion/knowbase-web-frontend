// 我的数据（knowbase web端，SDD 0044）的状态与算法：不取数、不渲染。
import type { Description, Entry, MethodKind, Recognition, Vocabulary } from '@/contracts/library'

// —— 展示到哪里（0044 第 2.2 节） ——

export const DISPLAY_APPS = ['knowbench', 'knowlab'] as const
export type DisplayApp = (typeof DISPLAY_APPS)[number]

export type ParsedUse =
  | { kind: 'app'; app: string }
  | { kind: 'market' }
  | { kind: 'expert'; expert: string; version: string | null }
  | { kind: 'other'; use: string }

export function parseUse(use: string): ParsedUse {
  if (use.startsWith('app:')) return { kind: 'app', app: use.slice(4) }
  if (use === 'market') return { kind: 'market' }
  if (use.startsWith('expert:')) {
    const [expert, version] = use.slice(7).split('@', 2)
    return { kind: 'expert', expert, version: version ?? null }
  }
  return { kind: 'other', use }
}

export function isShownTo(entry: Entry, use: string) {
  return entry.shown.includes(use)
}

// 买来的只有两个应用开关和「绑给自用专家」，没有交给 knowmart（许可继承卖家设置）
export function canHandToMarket(entry: Entry) {
  return entry.material.mine && entry.category !== 'purchased'
}

// —— 许可档（数据拓扑第 5.3 节）：只许本人用 < 可以经专家给别人用 < 可以出售 ——

export const LICENSES = ['self', 'via_expert', 'sale'] as const
const RANK: Record<string, number> = { self: 0, via_expert: 1, sale: 2 }

export function licenseRank(license: string) {
  return RANK[license] ?? 0
}

export function needsAttest(from: string, to: string) {
  return licenseRank(to) > licenseRank(from)
}

export function isLowering(from: string, to: string) {
  return licenseRank(to) < licenseRank(from)
}

// 只有自己上传的能改；采集来的、买来的、产出转来的由系统定（0044 第 2.2 节）
export function canChangeLicense(entry: Entry) {
  return entry.material.mine && entry.material.content_origin === 'upload'
}

// 产出区的才能「转为数据」；转过来的那份不在产出栏
export function canConvert(entry: Entry) {
  return (
    entry.category === 'output' &&
    entry.material.mine &&
    entry.material.provenance?.caller === 'knowbench' &&
    !entry.material.provenance.evidence
  )
}

// 产出不改（测试证据只增不改）；买来的、采集来的没有上传新版本
export function canAddVersion(entry: Entry) {
  return entry.material.mine && entry.category === 'uploaded'
}

// —— 筛选（0044 第 2.1 节） ——

export type Filters = {
  basis: string
  attributes: { revision: number; values: Record<string, string> } | null
  topic: string
  classification: SearchGroup[] | null
  dataFormat: string
  subject: string
  docClass: string
  docType: string
  year: string
  shownTo: string
  unconfirmed: boolean
}

export type KnowledgeView = 'directory' | 'categories'
export type AssetPageState = { scope: string; history: string[]; expired: boolean }

// 搜索前只记浏览条件。正文、勾选和待确认的操作均不随返回恢复。
export type ShelfView = { page: AssetPageState; order: string } & (
  | {
      kind: 'knowledge'
      mode: KnowledgeView
      conditions: Record<KnowledgeView, Filters>
      preference: boolean | null
    }
  | { kind: MethodKind; source: string; version?: number; draft: string }
)

export const EMPTY_FILTERS: Filters = {
  basis: '',
  attributes: null,
  topic: '',
  classification: null,
  dataFormat: '',
  subject: '',
  docClass: '',
  docType: '',
  year: '',
  shownTo: '',
  unconfirmed: false,
}

// —— 空间 ——

export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  const units = ['KB', 'MB', 'GB']
  let value = bytes / 1024
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }
  return `${value.toFixed(value >= 100 ? 0 : 1)} ${units[unit]}`
}

export function usagePercent(used: number, quota: number) {
  if (quota <= 0) return 0
  return Math.min(100, Math.round((used / quota) * 1000) / 10)
}

// —— 描述表单（接词表各维度，0049 第六节）：表单里一律是字符串 ——

export type Assignment = {
  industry: string
  classification_revision: number | null
  service_industries: string[]
  specialties: string[]
}
export type SearchGroup = Assignment & { descendants: boolean; unclassified: boolean }

export function classificationQuery(groups: SearchGroup[] | null) {
  if (!groups?.length) return null
  return JSON.stringify({
    revision: groups[0].classification_revision,
    choices: groups.map((group) => ({
      industry: group.industry || null,
      services: group.service_industries,
      specialties: group.specialties,
      descendants: group.descendants,
      unclassified: group.unclassified,
    })),
  })
}

export function classificationIssue(value: Assignment, v: Vocabulary, editing: boolean) {
  if (
    value.classification_revision !== null &&
    value.classification_revision !== v.classification_revision
  )
    return 'newer'
  if (
    [value.industry, ...value.service_industries].some(
      (code) => code && !v.industries.some((n) => n.code === code && n.active),
    )
  )
    return 'retired'
  for (const code of value.specialties) {
    const node = v.specialties.find((n) => n.code === code && n.active)
    if (!node) return 'retired'
    if (editing && !value.service_industries.includes(node.industry)) return 'missingService'
  }
  return null
}

export type Draft = Assignment & {
  partialYear?: string
  subject: string
  doc_type: string
  period_start: string
  period_end: string
  disclosed_on: string
  edition: string
  topics: string[]
  language: string
  attributes: Record<string, string | string[]>
}

export const EMPTY_DRAFT: Draft = {
  subject: '',
  doc_type: '',
  period_start: '',
  period_end: '',
  disclosed_on: '',
  edition: 'full',
  topics: [],
  industry: '',
  classification_revision: null,
  service_industries: [],
  specialties: [],
  language: '',
  attributes: {},
}

type DescriptionLike = Pick<
  Description,
  | 'subject'
  | 'doc_type'
  | 'period_start'
  | 'period_end'
  | 'disclosed_on'
  | 'edition'
  | 'topics'
  | 'industry'
  | 'classification_revision'
  | 'language'
  | 'attributes'
> &
  Partial<Pick<Assignment, 'service_industries' | 'specialties'>>

export function draftOf(d: DescriptionLike): Draft {
  return {
    subject: d.subject ?? '',
    doc_type: d.doc_type ?? '',
    period_start: d.period_start ?? '',
    period_end: d.period_end ?? '',
    disclosed_on: d.disclosed_on ?? '',
    edition: d.edition || 'full',
    topics: [...d.topics],
    industry: d.industry ?? '',
    classification_revision: d.classification_revision,
    service_industries: d.service_industries ?? [],
    specialties: d.specialties ?? [],
    language: d.language ?? '',
    attributes: { ...d.attributes },
  }
}

export function classOf(vocabulary: Vocabulary | undefined, docType: string) {
  return vocabulary?.doc_types[docType]?.class ?? null
}

export function isPeriodic(vocabulary: Vocabulary | undefined, docType: string) {
  return Boolean(vocabulary?.periodic[docType])
}

// 定期报告按年填：年初到报告期末（vocabulary.py 的 PERIODIC）
export function periodForYear(vocabulary: Vocabulary | undefined, docType: string, year: string) {
  const rule = vocabulary?.periodic[docType]
  if (!rule || !/^\d{4}$/.test(year)) return null
  return { period_start: `${year}-01-01`, period_end: `${year}-${rule.period_end}` }
}

// Keep the original fields across type changes until the owner removes them.
export function multiText(raw: string): string[] {
  return raw.split(/[、,，\r\n]/)
}

function attributesOf(draft: Draft) {
  const result: Record<string, string | string[]> = {}
  for (const [key, value] of Object.entries(draft.attributes)) {
    const cleaned = Array.isArray(value)
      ? [...new Set(value.map((item) => item.trim()).filter(Boolean))]
      : value.trim()
    if (cleaned.length) result[key] = cleaned
  }
  return result
}

export function visibleFields(
  vocabulary: Vocabulary | undefined,
  group: string | null,
  values: Record<string, string | string[]>,
) {
  const fields = vocabulary?.attributes.filter((rule) => rule.applies_to === group) ?? []
  const available = new Set<string>()
  for (let i = 0; i < fields.length; i++) {
    const n = available.size
    for (const field of fields) {
      const when = field.when
      if (!when) {
        available.add(field.code)
        continue
      }
      const raw = values[when.field]
      if (
        available.has(when.field) &&
        (Array.isArray(raw) ? raw.includes(when.value) : raw === when.value)
      )
        available.add(field.code)
    }
    if (available.size === n) break
  }
  return fields.filter((f) => available.has(f.code))
}

export function reviewDescription(draft: Draft, vocabulary: Vocabulary | undefined) {
  const group = classOf(vocabulary, draft.doc_type)
  const incompatible: string[] = []
  const issues: Record<string, 'tooLong' | 'tooMany'> = {}
  const contents = attributesOf(draft)
  const fields = visibleFields(vocabulary, group, contents)
  const missing = fields.filter((f) => f.required && !contents[f.code]).map((f) => f.code)
  for (const [key, value] of Object.entries(contents)) {
    const rule = fields.find((r) => r.code === key)
    const values = Array.isArray(value) ? value : [value]
    if (
      !rule ||
      Array.isArray(value) !== (rule.operator === 'includes') ||
      (rule.choices.length &&
        values.some((code) => !rule.choices.some((item) => item.code === code)))
    ) {
      incompatible.push(key)
    } else if (values.length > rule.max_items) issues[key] = 'tooMany'
    else if (values.some((item) => Array.from(item).length > rule.max_text)) issues[key] = 'tooLong'
  }
  return {
    incompatible,
    fields,
    missing,
    issues,
    blocked:
      !vocabulary ||
      !!classificationIssue(draft, vocabulary, true) ||
      !!draft.partialYear ||
      Object.keys(issues).length > 0 ||
      incompatible.length > 0,
  }
}

const orNull = (value: string) => (value.trim() ? value.trim() : null)

function normalizedSubject(value: string) {
  const subject = value.trim()
  return subject.startsWith('org:') ? subject : subject.toUpperCase()
}

// 改描述的请求体（整份替换）
export function descriptionBody(draft: Draft, confirm: boolean) {
  return {
    subject: orNull(normalizedSubject(draft.subject)),
    doc_type: orNull(draft.doc_type),
    period_start: orNull(draft.period_start),
    period_end: orNull(draft.period_end),
    disclosed_on: orNull(draft.disclosed_on),
    edition: draft.edition || 'full',
    topics: draft.topics,
    industry: orNull(draft.industry),
    service_industries: draft.service_industries,
    specialties: draft.specialties,
    classification_revision: draft.classification_revision,
    language: orNull(draft.language),
    attributes: attributesOf(draft),
    confirm,
  }
}

export type UploadOptions = {
  name: string
  confirm: boolean
  license: string
  attest: boolean
  process: boolean
}

// 上传的查询参数：描述放在参数里，研报的几维是一段 JSON；文件本身是请求体
export function uploadQuery(draft: Draft, options: UploadOptions) {
  const body = descriptionBody(draft, options.confirm)
  const query = new URLSearchParams({ name: options.name })
  for (const key of [
    'subject',
    'doc_type',
    'period_start',
    'period_end',
    'disclosed_on',
    'industry',
    'language',
  ] as const) {
    const value = body[key]
    if (value) query.set(key, value)
  }
  if (body.classification_revision)
    query.set('classification_revision', String(body.classification_revision))
  for (const key of ['service_industries', 'specialties'] as const)
    for (const code of body[key]) query.append(key, code)
  query.set('edition', body.edition)
  for (const topic of body.topics) query.append('topics', topic)
  if (Object.keys(body.attributes).length) query.set('attributes', JSON.stringify(body.attributes))
  if (options.confirm) query.set('confirm', 'true')
  query.set('license', options.license)
  if (options.attest) query.set('attest', 'true')
  if (options.process) query.set('process', 'true')
  return query
}

// —— 识别结果 + 直达上传带来的预填 ——

// 直达上传的链接带的描述（0044 第 2.4 节）：只认这几栏，值不合样子的不要
export const PREFILL_KEYS = [
  'subject',
  'doc_type',
  'period_start',
  'period_end',
  'disclosed_on',
  'edition',
] as const

const PREFILL_PATTERN: Record<(typeof PREFILL_KEYS)[number], RegExp> = {
  subject: /^[A-Za-z0-9.:-]{1,64}$/,
  doc_type: /^[a-z_]{1,32}$/,
  period_start: /^\d{4}-\d{2}-\d{2}$/,
  period_end: /^\d{4}-\d{2}-\d{2}$/,
  disclosed_on: /^\d{4}-\d{2}-\d{2}$/,
  edition: /^[a-z]{1,16}$/,
}

export function prefillOf(search: { get(name: string): string | null }): Partial<Draft> {
  const prefill: Partial<Draft> = {}
  for (const key of PREFILL_KEYS) {
    const value = search.get(key)
    if (value && PREFILL_PATTERN[key].test(value)) prefill[key] = value
  }
  return prefill
}

// 链接预填的照链接（那是应用要的那一样）；没预填的用识别出来的
export function mergeDraft(prefill: Partial<Draft>, recognition: Recognition | null): Draft {
  const recognized = recognition ? draftOf(recognition.description) : EMPTY_DRAFT
  return { ...EMPTY_DRAFT, ...recognized, ...prefill }
}

// 表单上哪几栏标「待确认」（识别出来的）：研报的几维记成 attributes.<键>
export function recognizedFields(recognition: Recognition | null, prefill: Partial<Draft>) {
  const fields = new Set(recognition?.fields ?? [])
  for (const key of Object.keys(prefill)) {
    fields.delete(key)
    if (key === 'period_start' || key === 'period_end') fields.delete('period')
  }
  return fields
}

// —— 同名同描述（0044 第 2.3 节）：问「作为新版本」还是「另一份资料」 ——

export function descriptionKey(d: {
  doc_type: string | null
  subject: string | null
  period_start: string | null
  period_end: string | null
  disclosed_on: string | null
  edition: string
}) {
  return [
    d.doc_type ?? '',
    normalizedSubject(d.subject ?? ''),
    d.period_start ?? '',
    d.period_end ?? '',
    d.disclosed_on ?? '',
    d.edition,
  ].join('|')
}

export function duplicatesOf(entries: Entry[], name: string, draft: Draft) {
  const key = descriptionKey({
    doc_type: orNull(draft.doc_type),
    subject: orNull(draft.subject),
    period_start: orNull(draft.period_start),
    period_end: orNull(draft.period_end),
    disclosed_on: orNull(draft.disclosed_on),
    edition: draft.edition || 'full',
  })
  return entries.filter(
    (e) =>
      e.material.mine &&
      e.category === 'uploaded' &&
      e.material.name === name &&
      descriptionKey(e.material.description) === key,
  )
}

// —— 地址（不带语言：i18n 的 Link 自己加） ——

export function remember(
  key:
    | 'preferenceOperation'
    | 'displayOperation'
    | 'folderOperation'
    | 'markOperation'
    | 'favoriteOperation'
    | 'readingOperation',
  operation: string | null,
) {
  const url = new URL(window.location.href)
  if (operation) url.searchParams.set(key, operation)
  else url.searchParams.delete(key)
  window.history.replaceState(window.history.state, '', url)
}

export const paths = {
  library: (
    category?: string | null,
    material?: string | null,
    version?: number | null,
    folder?: string | null,
    holding?: string | null,
  ) => {
    const query = new URLSearchParams()
    if (folder) query.set('folder', folder)
    if (category) query.set('category', category)
    if (material) query.set('material', material)
    if (material && version) query.set('version_no', String(version))
    if (material && version && holding) query.set('holding_id', holding)
    const tail = query.toString()
    return tail ? `/library?${tail}` : '/library'
  },
  upload: '/upload',
  consents: '/consents',
  settings: '/settings',
}
