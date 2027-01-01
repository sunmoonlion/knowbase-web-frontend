'use client'

// 我的数据的取数：同源 /api/web/v1/library，凭本人会话；改动带 CSRF。答复一律过 zod。
import {
  type UseQueryResult,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { useRef, useState } from 'react'
import type { z } from 'zod'
import type { AssetPageState } from '../model/library'

import {
  type Correction,
  correctionSchema,
  processingSchema,
  type ProcessingItem,
  preferenceSchema,
  type PreferenceDecision,
  conversionSchema,
  readingPageSchema,
  tablePageSchema,
  type TablePin,
  type TableWindow,
  readingReceiptSchema,
  type OfferInput,
  type ReadWindow,
  marksSchema,
  markReceiptSchema,
  type MarkChange,
  folderTreeSchema,
  folderImpactSchema,
  folderReceiptSchema,
  type FolderReceipt,
  type Organize,
  heldMethodSchema,
  methodPageSchema,
  type MethodKind,
  type Entry,
  shelfPageSchema,
  type DisplayRequest,
  type DisplayPreview,
  type DisplayReceipt,
  displayPreviewSchema,
  displayReceiptSchema,
  entrySchema,
  expertSchema,
  historyEntrySchema,
  impactSchema,
  authorizationPageSchema,
  platformPreviewSchema,
  platformReceiptSchema,
  type PlatformConsent,
  type PlatformPreview,
  readPageSchema,
  renditionSchema,
  subscriptionSchema,
  usageSchema,
  useSchema,
  versionSchema,
  sourcePageSchema,
  vocabularySchema,
  branchesSchema,
} from '@/contracts/library'
import { ApiClientError, requestJson } from '@/lib/common/api-client'

export const BASE = '/api/web/v1/library'
const seg = (value: string) => encodeURIComponent(value)
const material = (id: string) => `${BASE}/materials/${seg(id)}`

export class LibraryContractError extends Error {
  constructor(options?: { cause?: unknown }) {
    super('library_contract_invalid')
    this.name = 'LibraryContractError'
    if (options?.cause !== undefined) this.cause = options.cause
  }
}

export function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const parsed = schema.safeParse(value)
  if (!parsed.success) throw new LibraryContractError({ cause: parsed.error })
  return parsed.data
}

async function get<T>(schema: z.ZodType<T>, path: string): Promise<T> {
  return parse(schema, await requestJson<unknown>(path))
}

// 文件本身就是请求体（后端按原样收、50 MB 封顶）
export async function sendFile(
  path: string,
  file: Blob,
  csrfToken: string,
  method: 'PUT' | 'POST' = 'POST',
): Promise<unknown> {
  const response = await fetch(path, {
    method,
    credentials: 'same-origin',
    cache: 'no-store',
    redirect: 'manual',
    body: file,
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/octet-stream',
      'X-CSRF-Token': csrfToken,
    },
  })
  const payload = await response.json().catch(() => null)
  if (!response.ok) {
    const candidate = (payload ?? {}) as Record<string, unknown>
    throw new ApiClientError(response.status, {
      code: typeof candidate.code === 'string' ? candidate.code : 'request_failed',
      message_key: 'errors.requestFailed',
      retryable: false,
      correlation_id: typeof candidate.correlation_id === 'string' ? candidate.correlation_id : '',
    })
  }
  return payload
}

export function errorCode(error: unknown): string | null {
  if (error instanceof ApiClientError) return error.problem.code
  if (error instanceof LibraryContractError) return 'contract_invalid'
  return error ? 'request_failed' : null
}

export const keys = {
  all: ['knowbase', 'library'] as const,
  entry: (id: string) => [...keys.all, 'entry', id] as const,
  usage: () => [...keys.all, 'usage'] as const,
}

// —— 读 ——

export function useBranches(enabled: boolean) {
  return useQuery({
    queryKey: [...keys.all, 'classification-branches'],
    enabled,
    gcTime: 0,
    staleTime: 0,
    retry: false,
    queryFn: () => get(branchesSchema, BASE + '/classification-branches'),
  })
}
export function useVocabulary(enabled = true) {
  return useQuery({
    enabled,
    queryKey: [...keys.all, 'vocabulary'],
    queryFn: () => get(vocabularySchema, `${BASE}/vocabulary`),
    staleTime: 0,
    refetchOnWindowFocus: true,
  })
}

export function useUsage() {
  return useQuery({ queryKey: keys.usage(), queryFn: () => get(usageSchema, `${BASE}/usage`) })
}

const currentHolding = {
  gcTime: 0,
  staleTime: 0,
  retry: false,
  refetchOnWindowFocus: true,
} as const

function useAssetPage<T extends { next_cursor: string | null }>(
  scope: string,
  read: (url: string) => Promise<T>,
  resume?: AssetPageState,
) {
  const [state, set] = useState<AssetPageState>(resume ?? { scope, history: [], expired: false })
  const changed = state.scope !== scope
  const history = changed ? [] : state.history
  const cursor = history.at(-1)
  const url = cursor ? scope + '&cursor=' + seg(cursor) : scope
  const result = useQuery({
    ...currentHolding,
    queryKey: [...keys.all, 'page', url],
    queryFn: () => read(url),
  })
  const expired = !!cursor && errorCode(result.error) === 'cursor_expired'
  if (changed || expired) set({ scope, history: [], expired })
  const data = result.isSuccess ? result.data : undefined
  const next = data?.next_cursor
  return {
    ...result,
    data,
    position: state,
    expired: state.expired,
    page: history.length + 1,
    previous: cursor
      ? () => set({ scope, history: history.slice(0, -1), expired: false })
      : undefined,
    next: next ? () => set({ scope, history: [...history, next], expired: false }) : undefined,
  }
}

export function useEntries(
  filters: Record<string, string | null | undefined>,
  resume?: AssetPageState,
) {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(filters)) if (value) params.set(key, value)
  return useAssetPage(BASE + '/materials?' + params, (url) => get(shelfPageSchema, url), resume)
}

export function useCorrection(event: string): UseQueryResult<Correction> {
  return useQuery({
    ...currentHolding,
    queryKey: [...keys.all, 'correction', event],
    queryFn: async () => {
      const receipt = await get(correctionSchema, BASE + '/corrections/' + seg(event))
      if (receipt.event !== event) throw new LibraryContractError()
      return receipt
    },
  })
}

export function useEntry(id: string | null, version: number | null, holding: string | null) {
  return useQuery({
    queryKey: [...keys.entry(id ?? ''), 'version', version, holding],
    ...currentHolding,
    enabled: id !== null,
    queryFn: async () => {
      if (!id || (holding && !version)) throw new LibraryContractError()
      const params = new URLSearchParams()
      if (version) params.set('version_no', String(version))
      if (holding) params.set('holding_id', holding)
      const entry = await get(entrySchema, material(id) + (params.size ? '?' + params : ''))
      if (
        entry.material.material_id !== id ||
        (holding !== null && entry.holding_id !== holding) ||
        (version !== null && entry.version.version_no !== version) ||
        (entry.holding.version_no !== null && entry.holding.version_no !== entry.version.version_no)
      )
        throw new LibraryContractError()
      return entry
    },
  })
}

export function useMaterialUses(id: string) {
  return useQuery({
    queryKey: [...keys.all, 'uses', id],
    queryFn: () => get(useSchema.array(), material(id) + '/uses'),
  })
}

const folders = BASE + '/folders'

function checkTargets(request: Organize, results: FolderReceipt['results']) {
  const targets = request.targets ?? []
  if (
    targets.length !== results.length ||
    results.some(
      (item, i) =>
        item.material_id !== targets[i].material_id || item.version_no !== targets[i].version_no,
    )
  )
    throw new LibraryContractError()
}

export function useFolders(csrfToken: string, operation: string | null) {
  const refresh = useRefresh()
  const tree = useQuery({
    ...currentHolding,
    queryKey: [...keys.all, 'folders'],
    queryFn: () => get(folderTreeSchema, folders),
  })
  const lookup = useQuery({
    ...currentHolding,
    queryKey: [...keys.all, 'folders', 'receipts', operation],
    enabled: !!operation,
    queryFn: async () => {
      const row = await get(folderReceiptSchema, folders + '/decisions/' + seg(operation ?? ''))
      if (row.operation_id !== operation) throw new LibraryContractError()
      return row
    },
  })
  const preview = useMutation({
    retry: false,
    mutationFn: async (request: Organize) => {
      const result = parse(
        folderImpactSchema,
        await requestJson<unknown>(folders + '/preview', {
          method: 'POST',
          csrfToken,
          body: request,
        }),
      )
      checkTargets(request, result.results)
      return result
    },
  })
  const save = useMutation({
    retry: false,
    mutationFn: async (body: { operation_id: string; request: Organize; preview_id: string }) => {
      const receipt = parse(
        folderReceiptSchema,
        await requestJson<unknown>(folders + '/decisions', { method: 'POST', csrfToken, body }),
      )
      if (
        receipt.operation_id !== body.operation_id ||
        receipt.revision !== body.request.revision + 1
      )
        throw new LibraryContractError()
      checkTargets(body.request, receipt.results)
      return receipt
    },
    onSettled: refresh,
  })
  return { tree, lookup, preview, save }
}

function checkDisplay(expected: DisplayRequest, actual: DisplayRequest) {
  if (
    actual.app !== expected.app ||
    actual.visible !== expected.visible ||
    actual.targets.length !== expected.targets.length ||
    actual.targets.some(
      (item, i) =>
        item.material_id !== expected.targets[i].material_id ||
        item.version_no !== expected.targets[i].version_no,
    )
  )
    throw new LibraryContractError()
}

export function useDisplayPreview(csrfToken: string) {
  return useMutation({
    mutationFn: async (request: DisplayRequest) => {
      const data = parse(
        displayPreviewSchema,
        await requestJson<unknown>(BASE + '/display/preview', {
          method: 'POST',
          body: request,
          csrfToken,
        }),
      )
      checkDisplay(request, data.request)
      return data
    },
  })
}

export function useSaveDisplay(csrfToken: string) {
  const refresh = useRefresh()
  return useMutation({
    retry: false,
    mutationFn: async ({
      current,
      operation,
    }: {
      current: DisplayPreview | DisplayReceipt
      operation: string
    }) => {
      const body =
        'checks' in current
          ? {
              operation_id: operation,
              request: current.request,
              preview_id: current.preview_id,
              checks: current.checks,
            }
          : undefined
      const result = parse(
        displayReceiptSchema,
        await requestJson<unknown>(
          BASE + '/display/decisions' + (body ? '' : '/' + seg(operation) + '/continue'),
          {
            method: 'POST',
            body,
            csrfToken,
          },
        ),
      )
      if (result.operation_id !== operation) throw new LibraryContractError()
      checkDisplay(current.request, result.request)
      return result
    },
    onSettled: refresh,
  })
}

export function useConversion(id: string, version: number, operation: string | null) {
  return useQuery({
    queryKey: [...keys.entry(id), 'conversion', version, operation],
    ...currentHolding,
    retry: false,
    queryFn: async () => {
      const result = await get(
        conversionSchema,
        material(id) + '/conversion' + (operation ? '?operation=' + seg(operation) : ''),
      )
      if (
        result.source !== id ||
        result.version !== version ||
        (!result.saved && result.available.length)
      )
        throw new LibraryContractError()
      return result
    },
  })
}

export function useDisplayReceipt(id: string | null) {
  return useQuery({
    queryKey: [...keys.all, 'display-decision', id],
    enabled: Boolean(id),
    retry: false,
    queryFn: async () => {
      const result = await get(displayReceiptSchema, BASE + '/display/decisions/' + seg(id ?? ''))
      if (result.operation_id !== id) throw new LibraryContractError()
      return result
    },
  })
}

export function useVersions(id: string) {
  return useQuery({
    ...currentHolding,
    queryKey: [...keys.entry(id), 'versions'],
    queryFn: () => get(versionSchema.array(), `${material(id)}/versions`),
  })
}

export function useSources(id: string, version: number, holding: string, page: number) {
  return useQuery({
    ...currentHolding,
    queryKey: [...keys.entry(id), 'sources', version, holding, page],
    queryFn: () =>
      get(sourcePageSchema, pinnedFile(id, version, 'sources', holding) + '&page=' + page),
  })
}

export function useRenditions(id: string, versionNo: number, holding: string | null) {
  return useQuery({
    ...currentHolding,
    queryKey: [...keys.entry(id), 'renditions', versionNo, holding],
    queryFn: () => get(renditionSchema.array(), pinnedFile(id, versionNo, 'renditions', holding)),
  })
}

export function useProcessing(id: string, version: number) {
  const path = material(id) + '/versions/' + version + '/processing'
  const state = useQuery({
    ...currentHolding,
    queryKey: [...keys.entry(id), 'processing', version],
    queryFn: () => get(processingSchema.array(), path),
  })
  async function decision(operation: string, item: ProcessingItem, csrfToken?: string) {
    const result = csrfToken
      ? parse(
          processingSchema,
          await requestJson(item.can_withdraw ? path + '/' + seg(operation) : path, {
            method: item.can_withdraw ? 'DELETE' : 'POST',
            csrfToken,
            body: item.can_withdraw ? undefined : { operation, kind: item.kind, quote: item.quote },
          }),
        )
      : (await get(processingSchema.array().length(1), path + '?operation=' + seg(operation)))[0]
    if (
      !result ||
      result.operation !== operation ||
      result.kind !== item.kind ||
      result.rule !== item.rule
    )
      throw new LibraryContractError()
    return result
  }
  return { state, decision }
}

export function useHistory(id: string, enabled: boolean) {
  return useQuery({
    queryKey: [...keys.entry(id), 'history'],
    queryFn: () => get(historyEntrySchema.array(), `${material(id)}/history`),
    enabled,
  })
}

export type ReceiptView =
  | { owner: true; id: string }
  | { owner: false; id?: string; version?: string }
export function useReads(view: ReceiptView, enabled: boolean) {
  return useInfiniteQuery({
    queryKey: [...keys.all, 'reads', view.owner, view.id, view.owner ? null : view.version],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => {
      const url = view.owner ? `${material(view.id)}/reads` : `${BASE}/my-reads`
      const params = new URLSearchParams()
      if (!view.owner && view.id) params.set('material_id', view.id)
      if (!view.owner && view.version) params.set('version_no', view.version)
      if (pageParam) params.set('before', pageParam)
      return get(readPageSchema, params.size ? `${url}?${params}` : url)
    },
    getNextPageParam: (page) => page.next_before,
    enabled,
  })
}

export function impactQuery(id: string) {
  return {
    queryKey: [...keys.entry(id), 'impact'],
    queryFn: () => get(impactSchema, `${material(id)}/impact`),
  }
}

export function useImpact(id: string, enabled: boolean) {
  return useQuery({ ...impactQuery(id), enabled })
}

const prefUrl = BASE + '/display-preference'
const currentPreference = [...keys.all, 'preference', null] as const
export function usePreference(operation?: string) {
  const client = useQueryClient()
  return useQuery({
    ...currentHolding,
    refetchOnWindowFocus: !operation,
    queryKey: operation ? [...keys.all, 'preference', operation] : currentPreference,
    queryFn: async ({ signal }) => {
      const result = parse(
        preferenceSchema,
        await requestJson<unknown>(
          operation ? prefUrl + '?operation_id=' + encodeURIComponent(operation) : prefUrl,
          { signal },
        ),
      )
      if (operation) {
        if (result.operation_id !== operation) throw new LibraryContractError()
        void client.invalidateQueries({ queryKey: currentPreference })
      }
      return result
    },
  })
}

export function useSavePreference(csrfToken: string) {
  const client = useQueryClient()
  return useMutation({
    retry: false,
    mutationFn: async (action: PreferenceDecision) => {
      const saved = parse(
        preferenceSchema,
        await requestJson<unknown>(prefUrl, { method: 'PUT', body: action, csrfToken }),
      )
      if (
        saved.operation_id !== action.operation_id ||
        saved.revision !== action.revision + 1 ||
        saved.upload.join() !== action.upload.join() ||
        saved.collected.join() !== action.collected.join()
      )
        throw new LibraryContractError()
      return saved
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: currentPreference })
    },
  })
}

export function useExperts(enabled: boolean) {
  return useQuery({
    queryKey: [...keys.all, 'experts'],
    queryFn: () => get(expertSchema.array(), `${BASE}/experts`),
    enabled,
  })
}

export function useAuthorizations(filters: string) {
  return useInfiniteQuery({
    queryKey: [...keys.all, 'authorizations', filters],
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }) => {
      const params = new URLSearchParams(filters)
      if (pageParam) params.set('after', pageParam)
      const result = await get(authorizationPageSchema, BASE + '/authorizations?' + params)
      for (const r of result.items) {
        if (
          (r.kind === 'holding') !== (params.get('view') === 'received') ||
          (params.has('material_id') && r.material_id !== params.get('material_id')) ||
          (params.has('version_no') && r.version_no !== Number(params.get('version_no'))) ||
          (params.has('authorization_id') &&
            r.authorization_id !== params.get('authorization_id')) ||
          (r.method &&
            (r.method.material_id !== r.material_id || r.method.version_no !== r.version_no))
        )
          throw new LibraryContractError()
      }
      return result
    },
    getNextPageParam: (last) => last.next_after,
    retry: false,
    gcTime: 0,
    staleTime: 0,
  })
}

const platformPath = ({ app, kind, ref }: PlatformConsent) =>
  `${BASE}/platform-consents/${seg(app)}/${seg(kind)}/${seg(ref)}`

export function usePlatformDecisions(csrfToken: string, enabled: boolean) {
  const refresh = useRefresh()
  const pending = useQuery({
    queryKey: [...keys.all, 'platform-withdrawals'],
    enabled,
    queryFn: () => get(platformReceiptSchema.array(), `${BASE}/platform-withdrawals`),
  })
  const preview = useMutation({
    mutationFn: async (c: PlatformConsent) => {
      const current = await get(platformPreviewSchema, platformPath(c) + '/preview')
      if (platformPath(current) !== platformPath(c)) throw new LibraryContractError()
      return current
    },
  })
  const withdraw = useMutation({
    retry: false,
    mutationFn: async ({
      current,
      operationId,
    }: {
      current: PlatformPreview
      operationId: string
    }) => {
      const receipt = parse(
        platformReceiptSchema,
        await requestJson<unknown>(platformPath(current) + '/withdraw', {
          method: 'POST',
          csrfToken,
          body: {
            operation_id: operationId,
            revision: current.revision,
            preview_id: current.preview_id,
          },
        }),
      )
      if (
        receipt.operation_id !== operationId ||
        receipt.preview.preview_id !== current.preview_id ||
        receipt.preview.revision !== current.revision ||
        platformPath(receipt.preview) !== platformPath(current)
      )
        throw new LibraryContractError()
      return receipt
    },
    onSuccess: refresh,
  })
  const lookup = useMutation({
    mutationFn: async (operationId: string) => {
      const [first] = await get(
        platformReceiptSchema.array().length(1),
        `${BASE}/platform-withdrawals?operation_id=${seg(operationId)}`,
      )
      if (!first || first.operation_id !== operationId) throw new LibraryContractError()
      return first
    },
    onSuccess: refresh,
  })
  return { pending, preview, withdraw, lookup }
}

export function useSubscriptions() {
  return useQuery({
    queryKey: [...keys.all, 'subscriptions'],
    gcTime: 0,
    staleTime: 0,
    retry: false,
    queryFn: () => get(subscriptionSchema.array(), `${BASE}/subscriptions`),
  })
}

// 下载某一版：普通链接，凭会话 Cookie
function pinnedFile(
  id: string,
  versionNo: number,
  action: 'sources' | 'content' | 'reader' | `reader/${string}` | 'renditions' | 'marks' | 'facts',
  holding?: string | null,
) {
  return (
    material(id) +
    '/versions/' +
    versionNo +
    '/' +
    action +
    (holding ? '?holding_id=' + seg(holding) : '')
  )
}

export function downloadHref(id: string, versionNo: number, holding?: string | null) {
  return pinnedFile(id, versionNo, 'content', holding)
}

export function usePersonalTable(
  entry: Entry,
  pin: TablePin,
  query: TableWindow,
  csrfToken: string,
  pageIndex: number,
) {
  const id = entry.material.material_id
  const { version_no, sha256 } = entry.version
  const holding = entry.holding_id
  const limit = 20
  return useQuery({
    ...currentHolding,
    queryKey: [...keys.entry(id), 'facts', version_no, sha256, holding, pin, query, pageIndex],
    queryFn: async ({ signal }) => {
      const page = parse(
        tablePageSchema,
        await requestJson<unknown>(pinnedFile(id, version_no, 'facts', holding), {
          method: 'POST',
          csrfToken,
          signal,
          body: {
            sha256,
            rendition_no: pin.rendition_no,
            table_sha256: pin.sha256,
            ...query,
            limit,
          },
        }),
      )
      if (
        page.holding_id !== holding ||
        page.sha256 !== sha256 ||
        page.version_no !== version_no ||
        page.rendition_no !== pin.rendition_no ||
        page.table_sha256 !== pin.sha256 ||
        page.layer !== query.layer ||
        page.source_of !== query.source_of ||
        page.offset !== pageIndex * limit ||
        page.rows.length !== Math.min(limit, page.total - page.offset)
      )
        throw new LibraryContractError()
      return page
    },
  })
}

export function useReadingPage(
  entry: Entry,
  holding: string | null,
  query: ReadWindow,
  csrfToken: string,
) {
  const requested = useRef<string | undefined>(undefined)
  const id = entry.material.material_id
  const { version_no, sha256 } = entry.version
  return useQuery({
    ...currentHolding,
    queryKey: [...keys.entry(id), 'reading', version_no, sha256, holding, query],
    queryFn: async ({ signal }) => {
      const search = query.search_id
      const recall = !!search && requested.current === search
      requested.current = search
      const page = parse(
        readingPageSchema,
        recall
          ? await requestJson<unknown>(
              pinnedFile(id, version_no, `reader/${seg(search)}`, holding),
              { signal },
            )
          : await requestJson<unknown>(pinnedFile(id, version_no, 'reader', holding), {
              method: 'POST',
              csrfToken,
              signal,
              body: { sha256, ...query },
            }),
      )
      const width = page.kind === 'table' ? page.columns.length : 1
      if (
        (search && page.read_id !== search) ||
        page.rendition?.kind !== query.rendition?.kind ||
        page.rendition?.sha256 !== query.rendition?.sha256 ||
        page.rendition?.rendition_no !== query.rendition?.rendition_no ||
        (page.kind === 'pages') !== (query.rendition?.kind === 'pages') ||
        (query.rendition?.kind === 'text' && page.kind !== 'lines') ||
        page.version_no !== version_no ||
        page.sha256 !== sha256 ||
        page.sheet !== query.sheet ||
        page.sheets.length <= page.sheet ||
        page.scanned < page.total ||
        (page.members &&
          (page.kind !== 'table' || entry.material.content_origin !== 'disclosure')) ||
        (page.members &&
          page.members !== 'pending' &&
          (page.members.total !== page.scanned ||
            page.members.value_column >= width ||
            page.members.unit_column >= width ||
            page.members.unit_column === page.members.value_column ||
            page.members.empty > page.members.total ||
            new Set(page.rows.map((r) => r.member?.fact)).size !== page.rows.length ||
            new Set(page.rows.map((r) => r.member?.id)).size !== page.rows.length)) ||
        page.rows.some((r) => !!r.member !== (!!page.members && page.members !== 'pending')) ||
        (query.seek === undefined
          ? page.offset !== query.offset
          : page.offset % query.limit !== 0 ||
            !page.rows.some((row) => row.number === query.seek)) ||
        page.rows.length !== Math.min(query.limit, Math.max(0, page.total - page.offset)) ||
        new Set(page.rows.map((r) => r.number)).size !== page.rows.length ||
        page.rows.some((row) => row.values.length !== width)
      )
        throw new LibraryContractError()
      return page
    },
  })
}

export async function readingDecision(
  operation: string,
  csrfToken: string,
  action?: OfferInput | 'withdraw',
) {
  const root = BASE + '/reading-references'
  const url = root + '/' + seg(operation)
  const receipt = action
    ? parse(
        readingReceiptSchema,
        await requestJson(action === 'withdraw' ? url + '/withdraw' : root, {
          method: 'POST',
          csrfToken,
          body: action === 'withdraw' ? undefined : { ...action, operation },
        }),
      )
    : await get(readingReceiptSchema, url)
  if (receipt.operation !== operation || (action === 'withdraw' && !receipt.withdrawn_at))
    throw new LibraryContractError()
  return receipt
}

export const markKeys = [...keys.all, 'marks'] as const
export function useMarks(id: string, version: number) {
  return useQuery({
    ...currentHolding,
    queryKey: [...markKeys, id, version],
    queryFn: () => get(marksSchema, pinnedFile(id, version, 'marks')),
  })
}
export async function markDecision(operation: string, change?: MarkChange, csrfToken?: string) {
  const receipt = change
    ? parse(
        markReceiptSchema,
        await requestJson(BASE + '/marks', {
          method: 'POST',
          csrfToken,
          body: { ...change, operation },
        }),
      )
    : await get(markReceiptSchema, BASE + '/marks/' + seg(operation))
  if (
    receipt.operation !== operation ||
    (change &&
      (receipt.action !== change.action ||
        receipt.revision !== change.expected + 1 ||
        ('mark_id' in change && change.mark_id !== receipt.mark_id)))
  )
    throw new LibraryContractError()
  return receipt
}
// —— 改 ——

function useRefresh() {
  const client = useQueryClient()
  return () => client.invalidateQueries({ queryKey: keys.all })
}

export type AppendTarget = { id: string; expected: number }
export function useAddVersion(csrfToken: string) {
  const refresh = useRefresh()
  const mutation = useMutation({
    retry: false,
    mutationFn: async ({
      id,
      file,
      process,
      expected,
    }: AppendTarget & { file: File; process: boolean }) => {
      const query = new URLSearchParams({ name: file.name, expected_version: String(expected) })
      if (process) query.set('process', 'true')
      const saved = parse(
        entrySchema,
        await sendFile(`${material(id)}/versions?${query}`, file, csrfToken),
      )
      if (saved.material.material_id !== id || saved.version.version_no !== expected + 1)
        throw new LibraryContractError()
      return saved
    },
    onSuccess: refresh,
    onError: (error) => (errorCode(error) === 'version_conflict' ? refresh() : undefined),
  })
  const { error } = mutation
  const conflict = errorCode(error) === 'version_conflict'
  const uncertain =
    !!error &&
    (!(error instanceof ApiClientError) ||
      error.status < 400 ||
      error.status >= 500 ||
      error.status === 408)
  return { ...mutation, conflict, uncertain }
}

export function useLibraryActions(csrfToken: string) {
  const refresh = useRefresh()
  const send = async <T>(
    schema: z.ZodType<T> | null,
    path: string,
    method: string,
    body?: unknown,
  ) => {
    const answer = await requestJson<unknown>(path, { method, body, csrfToken })
    return schema ? parse(schema, answer) : (answer as T)
  }
  const setLicense = useMutation({
    mutationFn: ({ id, license, attest }: { id: string; license: string; attest: boolean }) =>
      send(entrySchema, `${material(id)}/license`, 'PUT', { license, attest }),
    onSuccess: refresh,
  })
  const show = useMutation({
    mutationFn: ({ id, use }: { id: string; use: string }) =>
      send(useSchema, `${material(id)}/uses`, 'POST', { use }),
    onSuccess: refresh,
  })
  const hide = useMutation({
    mutationFn: ({ id, use }: { id: string; use: string }) =>
      send(null, `${material(id)}/uses?${new URLSearchParams({ use })}`, 'DELETE'),
    onSuccess: refresh,
  })
  const remove = useMutation({
    mutationFn: ({ id }: { id: string }) => send(null, material(id), 'DELETE'),
    onSuccess: refresh,
  })
  const convert = useMutation({
    mutationFn: ({
      id,
      operation,
      name,
      license,
      attest,
    }: {
      id: string
      operation: string
      name?: string
      license: string
      attest: boolean
    }) =>
      send(entrySchema, `${material(id)}/convert`, 'POST', { operation, name, license, attest }),
    retry: false,
    onSuccess: refresh,
  })
  return {
    setLicense,
    show,
    hide,
    remove,
    convert,
  }
}

export function useHeldMethod(kind: MethodKind, id: string | null) {
  return useQuery({
    ...currentHolding,
    queryKey: [...keys.all, 'held-method', kind, id],
    enabled: !!id,
    queryFn: async () => {
      if (!id) throw new LibraryContractError()
      const data = await get(heldMethodSchema, BASE + '/methods/' + seg(id))
      if (data.id !== id || data.kind !== kind || data.conflict) throw new LibraryContractError()
      return data
    },
  })
}

export function useMethods(
  kind: MethodKind,
  {
    query,
    source,
    order = 'recent',
    limit = 30,
    methodId,
    classification,
    version,
    resume,
  }: {
    query?: string
    source?: string
    order?: string
    limit?: number
    methodId?: string
    classification?: string | null
    version?: number
    resume?: AssetPageState
  },
) {
  const params = new URLSearchParams({ kind, order, limit: String(limit) })
  if (query) params.set('q', query)
  if (source) params.set('source', source)
  if (classification) params.set('classification', classification)
  if (methodId) params.set('method_id', methodId)
  if (version !== undefined) params.set('version', String(version))
  return useAssetPage(
    BASE + '/methods?' + params,
    async (url) => {
      const page = await get(methodPageSchema, url)
      if (
        page.items.some(
          (item) =>
            item.kind !== kind ||
            (methodId && item.method_id !== methodId) ||
            (version !== undefined && item.version !== version) ||
            (source && !item.sources.some((s) => s === source)),
        )
      )
        throw new LibraryContractError()
      return page
    },
    resume,
  )
}
