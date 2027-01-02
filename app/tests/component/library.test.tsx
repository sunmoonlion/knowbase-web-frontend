import { webcrypto } from 'node:crypto'
// 我的数据的页面（features/library）：总栏认 knowmart 带来的地址；上传先识别、高档要勾
// 「我有权」；直达上传不扩大展示，传完回到原处。
import { HallLauncher } from '@/components/platform/hall-link'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  SupplyResult,
  SubscriptionScope,
  SubscriptionOrders,
  ConsentsPanel,
  SettingsPanel,
  UploadPanel,
} from '@/features/library'
import { MenuOwner } from '@/components/platform/owner-boundary'
import { LibraryWorkspace } from '@/app/[locale]/(dashboard)/library/workspace'
import { FavoritePanel } from '@/features/library/ui/favorite-panel'
import { ProcessingPanel } from '@/features/library/ui/processing-panel'
import messages from '@/messages/zh-CN.json'

let search = new URLSearchParams()
const push = vi.fn()
const replace = vi.fn()
const leave = vi.fn()

vi.mock('next/navigation', () => ({
  useSearchParams: () => search,
  useRouter: () => ({ push, replace }),
}))
vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
  useRouter: () => ({ push, replace }),
  usePathname: () => '/library',
}))
vi.mock('@/lib/leave-to', () => ({ leaveTo: (url: string) => leave(url) }))

const VOCABULARY = {
  version: 2,
  doc_classes: {
    disclosure: { name: '公告', publisher: '上市公司' },
    research: { name: '研报', publisher: '研究机构' },
  },
  doc_types: {
    annual_report: { name: '年报', class: 'disclosure' },
    research_company: { name: '公司研究', class: 'research' },
  },
  editions: { full: '全文', summary: '摘要' },
  topics: { results: '业绩' },
  classification_revision: 3,
  industries: [
    { code: 'ind_0021', label: '银行', active: true, parent: null },
    { code: 'ind_0022', label: '非银行金融', active: true, parent: null },
    { code: 'ind_0019', label: '食品饮料', active: true, parent: null },
  ],
  specialties: [
    { code: 'spc_0001', industry: 'ind_0021', parent: null, label: '授信评估', active: true },
    { code: 'spc_0002', industry: 'ind_0022', parent: null, label: '投资研究', active: true },
  ],
  languages: { zh: '中文' },
  attributes: [
    { code: 'institution', operator: 'substring', choices: [] },
    { code: 'analysts', operator: 'includes', choices: [] },
    { code: 'rating', operator: 'equal', choices: [] },
    { code: 'market', operator: 'equal', choices: [{ code: 'cn', label: 'A股' }] },
    {
      code: 'forecast',
      operator: 'includes',
      choices: [{ code: 'initiation', label: '首次覆盖' }],
    },
  ].map((rule) => ({
    ...rule,
    applies_to: 'research',
    when: null,
    required: false,
    max_text: 100,
    label: rule.code,
    max_items: rule.operator === 'includes' ? 20 : 1,
  })),
  formats: { pdf: 'PDF' },
  subject_kinds: ['cn_security'],
  periodic: { annual_report: { period_end: '12-31', deadline: '+1y 04-30' } },
}

function entry(id: string, category: string, name: string) {
  return {
    category,
    material: {
      material_id: id,
      name,
      mine: category !== 'purchased',
      content_origin: category === 'purchased' ? 'upload' : 'upload',
      license: 'self',
      description: {
        subject: '600519.SH',
        doc_type: 'annual_report',
        doc_class: 'disclosure',
        period_start: '2025-01-01',
        period_end: '2025-12-31',
        disclosed_on: null,
        data_format: 'pdf',
        edition: 'full',
        topics: [],
        industry: null,
        classification_revision: null,
        service_industries: [],
        specialties: [],
        language: null,
        attributes: {},
        status: 'confirmed',
        vocab_version: 2,
        resolvable: true,
      },
      current_version: 1,
      created_at: '2026-10-29T08:00:00+00:00',
      deleted: false,
      provenance: null,
    },
    holding_id: crypto.randomUUID(),
    description_revision: category === 'purchased' ? null : 0,
    visible_version_count: 1,
    ready_readings: id === 'm-up' ? ['text' as const, 'pages' as const] : [],
    holding: {
      basis: category === 'purchased' ? 'purchase' : 'upload',
      license: 'self',
      version_no: 1,
    },
    version: {
      version_no: 1,
      sha256: 'b'.repeat(64),
      size_bytes: 2048,
      media_type: 'application/pdf',
      created_at: '2026-10-29T08:00:00+00:00',
    },
    shown: category === 'purchased' ? ['app:knowbench'] : [],
  }
}

const ENTRIES = [
  entry('m-up', 'uploaded', '我的年报.pdf'),
  entry('m-buy', 'purchased', '买来的年报.pdf'),
]
const USAGE = {
  bytes_used: 4096,
  quota_bytes: 1024 ** 3,
  max_item_bytes: 50 * 1024 * 1024,
  accepted: ['.pdf'],
}
const SELECTION = {
  revision: 1,
  operation_id: crypto.randomUUID(),
  decided_at: '2026-12-29T06:30:00Z',
  upload: ['knowbench', 'knowlab'],
  collected: [],
}
const INACTIVE = { revision: 0, operation_id: null, decided_at: null, upload: [], collected: [] }

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function comparison(material_id: string, identity = false) {
  return {
    material_id,
    version: 1,
    revision: 0,
    digest: '1'.repeat(64),
    uses: 2,
    facts: 0,
    rule: null,
    blocked: null,
    differences: identity
      ? [{ field: 'doc_type', before: 'research_company', after: 'annual_report' }]
      : [],
  }
}
function descriptionWrites(id: string, writes: unknown[], identity = false) {
  const result = comparison(id, identity)
  return (url: string, init?: RequestInit) => {
    if (url.endsWith('/description/preview')) return json(result)
    if (url.endsWith('/description/changes')) {
      const { description, operation, reason } = JSON.parse(String(init?.body))
      writes.push(description)
      return json({
        ...result,
        revision: 1,
        operation,
        reason,
        confirmed: description.confirm,
        decided_at: '2026-12-30T12:00:00Z',
      })
    }
  }
}

function shelf(
  items: ReturnType<typeof entry>[],
  next: string | null = null,
  total = items.length,
) {
  return {
    items,
    overall: total,
    total,
    years: [2025],
    unconfirmed: 0,
    classification_pending: 0,
    basis_counts: Object.fromEntries(
      items.map(({ holding }) => [
        holding.basis,
        items.filter((row) => row.holding.basis === holding.basis).length,
      ]),
    ),
    next_cursor: next,
  }
}

function routes(
  extra: (url: string, init?: RequestInit) => Response | undefined = () => undefined,
) {
  return vi.fn(async (url: string, init?: RequestInit) => {
    const found = extra(url, init)
    if (found) return found
    if (url.endsWith('/marks')) return json([])
    if (url.endsWith('/library/folders')) return json({ revision: 0, items: [] })
    if (url.endsWith('/vocabulary')) return json(VOCABULARY)
    if (url.endsWith('/usage')) return json(USAGE)
    if (url.endsWith('/display-preference')) return json(SELECTION)
    if (url.endsWith('/library/materials/m-buy')) return json(ENTRIES[1])
    if (url.includes('/library/materials?') && init?.method !== 'POST') {
      const params = new URL(url, 'https://base.test').searchParams
      const rows = ENTRIES.filter(
        (r) => !params.get('category') || params.get('category') === r.category,
      )
      return json(shelf(rows))
    }
    if (url.endsWith('/experts')) return json([])
    if (url.includes('/versions')) return json([ENTRIES[1].version])
    return json({ code: 'unexpected' }, 404)
  })
}

function page(children: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <NextIntlClientProvider locale="zh-CN" messages={messages} timeZone="Asia/Shanghai">
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    </NextIntlClientProvider>,
  )
}

afterEach(() => {
  vi.unstubAllGlobals()
  search = new URLSearchParams()
  push.mockReset()
  replace.mockReset()
  leave.mockReset()
})

describe('ConsentsPanel', () => {
  const outcomes = ['lost', 'changed', 'confirmed', 'blocked']
  it.each(outcomes)('预览、取消和撤回后只查原操作 %s', async (mode) => {
    const t = messages.library.consents
    const id = crypto.randomUUID()
    const iso = '2026-12-16T03:00:00Z'
    const grant = {
      grant_id: crypto.randomUUID(),
      executor_app: 'knowlab',
      revision: 1,
      ref: 'review-1',
      expires_at: iso,
      reader_role: 'operator',
    }
    const item = {
      app: 'knowlab',
      kind: 'review',
      ref: 'case-a',
      items: [{ material_id: id, version_no: 1 }],
      created_at: iso,
      until: iso,
      operator_reads: 1,
    }
    const preview = {
      ...item,
      revision: crypto.randomUUID(),
      preview_id: crypto.randomUUID(),
      stop: [grant],
      independent: [{ ...grant, grant_id: crypto.randomUUID(), ref: 'other-2' }],
      released: 1,
      in_flight: 2,
    }
    const writes: Record<string, string>[] = []
    const lookups: string[] = []
    const receipt = () => ({
      operation_id: writes[0].operation_id,
      preview,
      effective_at: iso,
      synced_at: null,
    })
    vi.stubGlobal(
      'fetch',
      routes((url, init) => {
        if (url.includes('/authorizations?') && mode === 'lost' && lookups.length)
          return json({}, 503)
        if (url.includes('/authorizations?'))
          return json({
            items:
              writes.length && mode !== 'changed'
                ? []
                : [
                    {
                      ...item,
                      authorization_id: id,
                      key: 'scope',
                      kind: 'platform',
                      purpose: item.kind,
                      reference: item.ref,
                      material_id: id,
                      version_no: 1,
                      scope: null,
                      basis: null,
                      name: 'case',
                      revision: null,
                      reader_role: null,
                      expires_at: null,
                      ended_at: null,
                      state: 'active',
                      method: null,
                      starts_at: null,
                      renditions: [],
                    },
                  ],
            checked_at: iso,
            next_after: null,
          })
        if (url.endsWith('/platform-withdrawals')) return json([])
        if (url.endsWith('/case-a/preview'))
          return json(
            writes.length
              ? {
                  ...preview,
                  preview_id: crypto.randomUUID(),
                  stop: [{ ...grant, ref: 'new-dependency', grant_id: crypto.randomUUID() }],
                }
              : preview,
          )
        if (url.endsWith('/case-a/withdraw')) {
          expect(init?.method).toBe('POST')
          writes.push(JSON.parse(String(init?.body)))
          if (mode === 'lost') throw new Error('response lost')
          if (mode === 'changed') return json({ code: 'preview_changed' }, 409)
          return json(receipt())
        }
        if (url.includes('/platform-withdrawals?')) {
          lookups.push(url)
          if (mode === 'blocked') return json({}, lookups.length === 1 ? 503 : 403)
          return json([{ ...receipt(), synced_at: iso }])
        }
      }),
    )
    page(<ConsentsPanel csrfToken={'c'.repeat(32)} />)
    fireEvent.click(await screen.findByRole('button', { name: t.preview }))
    expect(await screen.findByText(/review-1/)).toBeDefined()
    expect(screen.getByText(/other-2/)).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: t.cancel }))
    expect(writes).toEqual([])
    fireEvent.click(await screen.findByRole('button', { name: t.preview }))
    const button = await screen.findByRole('button', { name: t.withdraw })
    fireEvent.click(button)
    fireEvent.click(button)
    await waitFor(() => expect(writes).toHaveLength(1))
    expect(writes[0]).toEqual({
      operation_id: expect.any(String),
      revision: preview.revision,
      preview_id: preview.preview_id,
    })
    if (mode === 'changed') {
      expect(await screen.findByText(messages.library.errors.preview_changed)).toBeDefined()
      expect(screen.queryByRole('button', { name: t.withdraw })).toBeNull()
      expect(lookups).toEqual([])
      fireEvent.click(screen.getByRole('button', { name: t.preview }))
      expect(await screen.findByText(t.changed)).toBeDefined()
      expect(screen.getByText(/new-dependency/)).toBeDefined()
      expect(screen.getByText(/review-1/)).toBeDefined()
      expect(writes).toHaveLength(1)
    } else if (mode === 'blocked') {
      expect(await screen.findByText(t.pendingSync)).toBeVisible()
      const check = () => fireEvent.click(screen.getByRole('button', { name: t.check }))
      check()
      await screen.findByRole('alert')
      expect(screen.getByText(/case-a/)).toBeVisible()
      expect(screen.getByText(new RegExp(writes[0].operation_id))).toBeVisible()
      check()
      await waitFor(() => expect(screen.queryByText(/case-a/)).toBeNull())
      expect(screen.queryByText(t.pendingSync)).toBeNull()
      expect(new URL(window.location.href).searchParams.get('withdrawal')).toBe(
        writes[0].operation_id,
      )
      expect(lookups).toEqual(Array(2).fill(expect.stringContaining(writes[0].operation_id)))
      expect(writes).toHaveLength(1)
    } else {
      if (mode === 'confirmed') {
        expect(await screen.findByText(t.pendingSync)).toBeDefined()
        fireEvent.click(screen.getByRole('button', { name: t.check }))
      }
      expect(await screen.findByText(t.synced)).toBeDefined()
      if (mode === 'lost') {
        expect(await screen.findByText(messages.library.authorizations.offline)).toBeVisible()
        expect(screen.queryByRole('button', { name: t.preview })).toBeNull()
        expect(screen.getByText(new RegExp(writes[0].operation_id))).toBeVisible()
      }
      expect(lookups).toHaveLength(1)
      expect(lookups[0]).toContain('operation_id=' + writes[0].operation_id)
      expect(writes).toHaveLength(1)
    }
    window.history.replaceState(null, '', '/')
  })
})

describe('授权清单', () => {
  const t = messages.library.authorizations
  const id = crypto.randomUUID()
  const at = '2026-12-16T02:00:00Z'
  const row = {
    key: 'version1',
    authorization_id: crypto.randomUUID(),
    material_id: id,
    name: '演示账表',
    kind: 'holding',
    basis: 'purchase',
    reference: 'order-1',
    version_no: 1,
    purpose: 'purchase',
    scope: 'self',
    app: null,
    state: 'active',
    reader_role: null,
    created_at: at,
    expires_at: null,
    ended_at: null,
    revision: null,
    operator_reads: null,
    method: null,
    starts_at: null,
    renditions: [],
  }
  it.each(['tool', 'expert'])(
    '只从已核实的 %s 持有依据返回原版，重查不沿用旧说明',
    async (kind) => {
      const held = {
        ...row,
        material_id: null,
        name: '校对装箱单',
        kind: 'held_' + kind,
        app: kind === 'tool' ? 'knowlab' : 'knowmart',
        reference: crypto.randomUUID(),
        basis: kind === 'tool' ? 'author' : 'market',
        purpose: null,
        scope: null,
        state: 'unverified',
      }
      let mode = 'ready'
      search = new URLSearchParams({ view: 'received', authorization_id: row.authorization_id })
      vi.stubGlobal(
        'fetch',
        routes((url, init) => {
          expect(init?.method ?? 'GET').toBe('GET')
          expect(url).toContain(
            '/authorizations?view=received&authorization_id=' + row.authorization_id,
          )
          if (mode === 'lost') return json({}, 503)
          const items =
            mode === 'conflict'
              ? [{ ...held, name: null }]
              : mode === 'grant'
                ? [{ ...held, state: 'active', scope: 'run' }]
                : [held]
          return json({ items, checked_at: at, next_after: null })
        }),
      )
      page(<ConsentsPanel csrfToken="test" />)
      const match = { name: '查看所持版本说明' }
      expect(await screen.findByRole('link', match)).toHaveAttribute(
        'href',
        '/library?method_kind=' + kind + '&method_holding=' + row.authorization_id,
      )
      fireEvent.click(screen.getByText(t.details))
      expect(screen.getByText(held.reference)).toBeVisible()
      expect(screen.getByText(messages.library.methods.rights)).toBeVisible()
      expect(screen.queryByRole('link', { name: t.material })).toBeNull()
      mode = 'lost'
      fireEvent.click(screen.getByRole('button', { name: t.refresh }))
      await screen.findByText(t.offline)
      expect(screen.queryByRole('link', match)).toBeNull()
      expect(screen.queryByText(held.reference)).toBeNull()
      mode = 'conflict'
      fireEvent.click(screen.getByRole('button', { name: t.refresh }))
      expect(await screen.findByText(messages.library.methods.conflict)).toBeVisible()
      expect(screen.queryByRole('link', match)).toBeNull()
      expect(screen.queryByText(/校对装箱单/)).toBeNull()
      mode = 'grant'
      fireEvent.click(screen.getByRole('button', { name: t.refresh }))
      await screen.findByText(t.offline)
      expect(screen.queryByRole('link', match)).toBeNull()
      expect(screen.queryByText(held.reference)).toBeNull()
    },
  )
  it('授权清单只传准确版本与方法末次调用，查回失败便不再提供链接', async () => {
    const call = crypto.randomUUID()
    const candidate = {
      ...row,
      kind: 'method',
      purpose: 'delegation',
      app: 'knowbench',
      method: {
        task_id: crypto.randomUUID(),
        material_id: id,
        version_no: 1,
        purpose: '核对数据',
        path: [crypto.randomUUID(), call].map((call_id) => ({
          method_id: crypto.randomUUID(),
          call_id,
          version: 1,
          definition_digest: 'sha256:' + '1'.repeat(64),
        })),
      },
    }
    const items = [
      candidate,
      { ...candidate, key: 'invalid', method: null },
      { ...candidate, key: 'unrelated', app: 'knowlab' },
    ]
    let available = true
    search = new URLSearchParams({ view: 'issued' })
    vi.stubGlobal(
      'fetch',
      routes((url, init) => {
        expect(init?.method ?? 'GET').toBe('GET')
        if (url.endsWith('/cross-app/links'))
          return json({
            app: 'knowbase',
            targets: {
              knowbench: { web_base_url: 'https://work.example' },
            },
          })
        return available
          ? json({ items, checked_at: at, next_after: null })
          : json({ code: 'offline' }, 503)
      }),
    )
    page(<ConsentsPanel csrfToken="test" />)
    const link = await screen.findByRole('link', { name: t.openTask })
    expect(link).toHaveAttribute(
      'href',
      `https://work.example/zh-CN/dashboard?material_use=${row.authorization_id}.${id}.1.${call}&from=knowbase`,
    )
    available = false
    fireEvent.click(screen.getByRole('button', { name: t.refresh }))
    await screen.findByText(t.offline)
    expect(screen.queryByRole('link', { name: t.openTask })).toBeNull()
  })
  it.each(['active', 'unverified', 'expired', 'ended'])(
    '指定分享 %s 只在有效时提示阅读，其余保留查证',
    async (state) => {
      const active = state === 'active'
      const entry = {
        ...row,
        state,
        kind: 'sharing',
        app: 'knowbase',
        basis: 'sharing',
        name: active ? row.name : null,
        material_id: active ? id : null,
        purpose: active ? 'read' : null,
        scope: active ? 'read' : null,
        expires_at: new Date(Date.now() + (state === 'expired' ? -60000 : 60000)).toISOString(),
      }
      search = new URLSearchParams({ view: 'received' })
      vi.stubGlobal(
        'fetch',
        routes((url, init) => {
          expect(init?.method ?? 'GET').toBe('GET')
          expect(url).toContain('/authorizations?view=received')
          return json({ items: [entry], checked_at: at, next_after: null })
        }),
      )
      page(<ConsentsPanel csrfToken="test" />)
      const label = active ? t.openShare : t.reviewShare
      expect(await screen.findByRole('link', { name: label })).toHaveAttribute(
        'href',
        '/consents?view=received&kind=sharing&authorization_id=' + row.authorization_id,
      )
      expect(screen.queryByRole('link', { name: active ? t.reviewShare : t.openShare })).toBeNull()
    },
  )
  it('从本人取得依据按版本续查，翻页只取下一组，异常时不提供原页操作', async () => {
    search = new URLSearchParams({ view: 'received', material_id: id, version_no: '1' })
    const urls: string[] = []
    let fail = false
    vi.stubGlobal(
      'fetch',
      routes((url, init) => {
        expect(init?.method ?? 'GET').toBe('GET')
        urls.push(url)
        if (fail) return json({ code: 'offline' }, 503)
        if (url.includes('after='))
          return json({
            items: [
              {
                ...row,
                key: 'version2',
                reference: 'order-2',
                authorization_id: crypto.randomUUID(),
              },
            ],
            checked_at: at,
            next_after: null,
          })
        return json({ items: [row], checked_at: at, next_after: 'version1' })
      }),
    )
    page(<ConsentsPanel csrfToken="test" />)
    fireEvent.click(await screen.findByRole('button', { name: t.more }))
    await waitFor(() => expect(screen.getAllByText(t.details)).toHaveLength(2))
    expect(urls).toHaveLength(2)
    expect(urls[1]).toContain('after=version1')
    for (const url of urls) {
      expect(url).toContain('view=received')
      expect(url).toContain('material_id=' + id)
      expect(url).toContain('version_no=1')
    }
    expect(screen.queryByText(messages.library.consents.preview)).toBeNull()
    fail = true
    fireEvent.click(screen.getByRole('button', { name: t.refresh }))
    expect(await screen.findByText(t.offline)).toBeVisible()
    expect(within(screen.getByRole('list')).getAllByText(t.states.unverified)).toHaveLength(2)
    expect(screen.queryByText(t.material)).toBeNull()
  })
  it.each([401, 403, 404])('重查返回 %i 时隐藏原资料和依据', async (status) => {
    search = new URLSearchParams({ view: 'received' })
    let calls = 0
    vi.stubGlobal(
      'fetch',
      routes((_url, init) => {
        expect(init?.method ?? 'GET').toBe('GET')
        return ++calls === 1
          ? json({ items: [row], checked_at: at, next_after: 'version1' })
          : json({}, status)
      }),
    )
    page(<ConsentsPanel csrfToken="test" />)
    expect(await screen.findByText(/演示账表/)).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: t.more }))
    await screen.findByRole('alert')
    expect(screen.getByRole('button', { name: messages.library.consents.checkScope })).toBeVisible()
    expect(screen.queryByText(/演示账表/)).toBeNull()
    expect(screen.queryByText(/order-1/)).toBeNull()
    expect(screen.queryByText(t.more)).toBeNull()
    expect(calls).toBe(2)
  })
  it('清空筛选仍钉住授权号和资料版本，读法按该项回执展开', async () => {
    search = new URLSearchParams({
      view: 'issued',
      authorization_id: row.authorization_id,
      material_id: id,
      version_no: '1',
      state: 'active',
      search: 'one',
    })
    const urls: URL[] = []
    vi.stubGlobal(
      'fetch',
      routes((url) => {
        if (url.endsWith('/platform-withdrawals')) return json([])
        urls.push(new URL(url, 'https://example.test'))
        return json({
          items: [{ ...row, kind: 'run', renditions: [{ kind: 'text', revision: 2 }] }],
          checked_at: at,
          next_after: null,
        })
      }),
    )
    page(<ConsentsPanel csrfToken="test" />)
    const reset = screen.getByRole('button', { name: t.reset })
    fireEvent.click(await screen.findByText(t.details))
    expect(screen.getByText(t.terms.text + ' v2')).toBeVisible()
    fireEvent.click(reset)
    await waitFor(() => expect(urls).toHaveLength(2))
    expect(screen.getByRole('searchbox', { name: t.search })).toHaveValue('')
    const params = urls[1].searchParams
    expect(params.get('authorization_id')).toBe(row.authorization_id)
    expect(params.get('material_id')).toBe(id)
    expect(params.get('version_no')).toBe('1')
    expect(params.has('state')).toBe(false)
    expect(params.has('search')).toBe(false)
  })
  it('订阅回原号原修订，旧消息不允许改新版本', async () => {
    const input = {
      ...row,
      kind: 'subscription',
      purpose: '读报',
      name: null,
      basis: null,
      material_id: null,
      version_no: null,
      app: 'knowfeed',
      reference: 'sub-1',
      revision: 1,
    }
    const network = routes((url) => {
      if (url.includes('/authorizations?'))
        return json({ items: [input], checked_at: at, next_after: null })
      if (url.endsWith('/platform-withdrawals')) return json([])
      if (url.endsWith('/subscriptions'))
        return json(
          [1, 2].map((revision) => ({
            subscription_id: 'sub-1',
            revision,
            by: 'url',
            purpose: '第' + revision + '期',
            starts_on: '2026-12-01',
            ends_on: '2027-01-01',
            subjects: [],
            doc_types: [],
            urls: ['https://example.org'],
            topic: null,
            pick_each_round: false,
            created_at: at,
          })),
        )
    })
    vi.stubGlobal('fetch', network)
    const mounted = page(<ConsentsPanel csrfToken="test" />)
    const a = await screen.findByRole('link', { name: t.subscription })
    expect(a.getAttribute('href')).toBe('/subscriptions?subscription=sub-1&revision=1')
    mounted.unmount()
    search = new URLSearchParams({ subscription: 'sub-1', revision: '1' })
    page(<SubscriptionScope />)
    expect(await screen.findByText('第1期')).toBeVisible()
    expect(screen.queryByText('第2期')).toBeNull()
    expect(screen.getByText(/已有第 2 次修订/)).toBeVisible()
    expect(network.mock.calls.every(([, init]) => (init?.method ?? 'GET') === 'GET')).toBe(true)
  })
  it('查订阅原单不显示其他人或其他修订，许可仍单独核对', async () => {
    const order = {
      item_id: id,
      version: 2,
      kind: 'topic',
      state: 'active',
      name: '本人的原订阅',
      next_at: at,
      interval_hours: 12,
      latest_at: null,
      latest: null,
      expires_at: null,
    }
    const owner = crypto.randomUUID()
    let actor = owner
    const network = vi.fn(async (url: string) =>
      url.endsWith('/subscriptions')
        ? json([])
        : json({ actor_id: actor, items: [order], following: null }),
    )
    vi.stubGlobal('fetch', network)
    const mount = () => page(<SubscriptionOrders owner={owner} locale="zh-CN" />)
    search = new URLSearchParams({ subscription: id, revision: '1' })
    let view = mount()
    expect(await screen.findByText('暂时无法核实')).toBeVisible()
    expect(screen.queryByText(/本人的原订阅/)).toBeNull()
    view.unmount()
    search.set('revision', '2')
    actor = crypto.randomUUID()
    view = mount()
    expect(await screen.findByText('暂时无法核实')).toBeVisible()
    expect(screen.queryByText(/本人的原订阅/)).toBeNull()
    view.unmount()
    actor = owner
    mount()
    expect(await screen.findByText(/本人的原订阅/)).toBeVisible()
    expect(network).toHaveBeenCalledWith(
      '/api/web/v1/library/subscription-orders/' + id + '?revision=2',
      expect.objectContaining({ method: 'GET' }),
    )
  })
  it('指定资料却省略版本时不自动改查全部读取', () => {
    const network = vi.fn()
    vi.stubGlobal('fetch', network)
    search = new URLSearchParams({ view: 'reads', material_id: id })
    page(<ConsentsPanel csrfToken="test" />)
    expect(screen.getByRole('alert')).toHaveTextContent(t.invalid)
    expect(network).not.toHaveBeenCalled()
  })
  it('按本人整理的读取回执查已确认的账单，待核项和他人使用不产生入口', async () => {
    const id = crypto.randomUUID(),
      reference = crypto.randomUUID()
    const entry = (paid: boolean) => ({
      receipt_id: crypto.randomUUID(),
      material_id: id,
      at: '2027-01-01T01:00:00Z',
      version_no: 1,
      operation: 'rendition',
      app: 'knowbench',
      sha256: '1'.repeat(64),
      mine: true,
      reader_role: 'executor',
      grant_id: null,
      revision: null,
      reference: null,
      purpose: null,
      process: null,
      method_call_id: null,
      function_call_id: null,
      reading: {
        kind: 'organization',
        first: 1,
        last: 2,
        task: crypto.randomUUID(),
        operation: crypto.randomUUID(),
        rendition: { kind: 'text', rendition_no: 1, sha256: 'a'.repeat(64) },
        bill: paid ? { currency: 'CNY', billing_reference: reference } : null,
      },
    })
    const items = [entry(true), entry(false)]
    let calls = 0
    const network = routes((url) => {
      if (url.endsWith('/cross-app/links'))
        return json({
          app: 'knowbase',
          targets: { knowservice: { web_base_url: 'https://service.example' } },
        })
      if (url.endsWith('/library/my-reads'))
        return json({ items, next_before: null }, ++calls > 1 ? 403 : 200)
    })
    vi.stubGlobal('fetch', network)
    search = new URLSearchParams({ view: 'reads' })
    const mounted = page(<ConsentsPanel csrfToken="test" />)
    for (const item of items) fireEvent.click(await screen.findByText('回执 ' + item.receipt_id))
    const link = await screen.findByRole('link', { name: '本人账单 · ' + reference })
    expect(link).toHaveAttribute(
      'href',
      'https://service.example/zh-CN/dashboard?section=account&currency=CNY&usage_ref=' +
        reference +
        '&from=knowbase',
    )
    expect(screen.getByText(messages.library.organization.billPending)).toBeVisible()
    expect(document.querySelectorAll('a[href*="usage_ref="]')).toHaveLength(1)
    mounted.unmount()
    page(<ConsentsPanel csrfToken="test" />)
    await waitFor(() => expect(calls).toBe(2))
    expect(screen.queryByText(/本人账单/)).toBeNull()
    expect(network.mock.calls.every(([, init]) => (init?.method ?? 'GET') === 'GET')).toBe(true)
  })
  it('资料链接指定本版读取，错误链接不放宽范围', async () => {
    const urls: string[] = []
    vi.stubGlobal(
      'fetch',
      routes((url) => {
        urls.push(url)
        return json({ items: [], next_before: null })
      }),
    )
    search = new URLSearchParams({ view: 'reads', material_id: id, version_no: '2' })
    const mounted = page(<ConsentsPanel csrfToken="test" />)
    await waitFor(() =>
      expect(urls).toEqual(['/api/web/v1/library/my-reads?material_id=' + id + '&version_no=2']),
    )
    mounted.unmount()
    search.append('material_id', crypto.randomUUID())
    page(<ConsentsPanel csrfToken="test" />)
    expect(screen.getByRole('alert')).toHaveTextContent(t.invalid)
    expect(urls).toHaveLength(1)
  })
})

describe('LibraryWorkspace', () => {
  it('建立文件夹发生版本冲突保留名称，确认丢包只查原号，目录失联仍显示回执', async () => {
    const t = messages.library.folders
    const parent = crypto.randomUUID()
    const created = crypto.randomUUID()
    const preview = crypto.randomUUID()
    let revision = 2,
      checks = 0,
      writes = 0,
      last = ''
    const previews: unknown[] = []
    search = new URLSearchParams({ folder: parent })
    vi.stubGlobal(
      'fetch',
      routes((url, init) => {
        if (url.endsWith('/folders') && checks) throw new Error('offline')
        if (url.endsWith('/folders'))
          return json({ revision, items: [{ id: parent, name: '原目录', parent: null }] })
        if (url.endsWith('/folders/preview')) {
          previews.push(JSON.parse(String(init?.body)))
          if (previews.length === 1) {
            revision++
            return json({ code: 'folder_changed' }, 409)
          }
          return json({ preview_id: preview, results: [], affected: 0, unfiled: 0, subtree: [] })
        }
        if (url.endsWith('/folders/decisions')) {
          writes++
          const body = JSON.parse(String(init?.body))
          last = body.operation_id
          expect(body.preview_id).toBe(preview)
          expect(new URL(window.location.href).searchParams.get('folderOperation')).toBe(last)
          throw new Error('lost')
        }
        if (url.endsWith('/folders/decisions/' + last)) {
          checks++
          return json({ revision: 4, operation_id: last, selected: created, results: [] })
        }
      }),
    )
    page(<LibraryWorkspace csrfToken={'c'.repeat(32)} />)
    const create = await screen.findByRole('button', { name: t.create })
    await waitFor(() => expect(create).toBeEnabled())
    fireEvent.click(create)
    expect(screen.getByRole('button', { name: '分类' })).toBeDisabled()
    fireEvent.change(screen.getByLabelText(t.name), { target: { value: ' 观点 ' } })
    fireEvent.click(screen.getByRole('button', { name: t.preview }))
    expect(await screen.findByText(t.changed)).toBeVisible()
    expect(screen.getByLabelText(t.name)).toHaveValue(' 观点 ')
    fireEvent.click(screen.getByRole('button', { name: t.preview }))
    fireEvent.click(await screen.findByRole('button', { name: t.confirm }))
    expect(await screen.findByRole('button', { name: t.back })).toBeVisible()
    expect(screen.getByRole('button', { name: '分类' })).toBeDisabled()
    expect(previews).toEqual(
      [2, 3].map((revision) => ({
        action: 'create',
        revision,
        destination: parent,
        name: '观点',
        targets: [],
      })),
    )
    expect(screen.queryByRole('button', { name: t.confirm })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: t.back }))
    expect(await screen.findByText(t.offline)).toBeVisible()
    expect(screen.getByText(t.done.replace('{id}', last))).toBeVisible()
    expect(screen.queryByRole('button', { name: t.confirm })).toBeNull()
    expect(replace).toHaveBeenCalledWith('/library?folder=' + created)
    expect([writes, checks]).toEqual([1, 1])
    expect(new URL(window.location.href).searchParams.has('folderOperation')).toBe(false)
  })

  it('批量整理保留失败行，不能在全部知识下移动资料', async () => {
    const t = messages.library.folders
    const dest = crypto.randomUUID()
    const rows = ['分区甲', '分区乙'].map((name) => entry(crypto.randomUUID(), 'uploaded', name))
    const results = rows.map((row, i) => ({
      material_id: row.material.material_id,
      version_no: 1,
      status: i ? 'unavailable' : 'changed',
    }))
    const writes: unknown[] = []
    vi.stubGlobal(
      'fetch',
      routes((url, init) => {
        if (url.endsWith('/folders'))
          return json({ revision: 1, items: [{ id: dest, name: '库存', parent: null }] })
        if (url.includes('/library/materials?')) return json(shelf(rows))
        if (url.endsWith('/folders/preview'))
          return json({
            preview_id: crypto.randomUUID(),
            affected: 1,
            unfiled: 0,
            subtree: [],
            results,
          })
        if (url.endsWith('/folders/decisions')) {
          const decision = JSON.parse(String(init?.body))
          writes.push(decision.request)
          return json({ operation_id: decision.operation_id, revision: 2, selected: null, results })
        }
      }),
    )
    page(<LibraryWorkspace csrfToken={'c'.repeat(32)} />)
    fireEvent.click(await screen.findByLabelText('全选本页'))
    fireEvent.click(screen.getByRole('button', { name: '整理目录' }))
    expect(document.activeElement).toContainElement(screen.getByRole('button', { name: t.add }))
    fireEvent.click(screen.getByRole('button', { name: '展示与删除' }))
    expect(document.activeElement).toContainElement(screen.getByRole('button', { name: '删' }))
    fireEvent.click(screen.getByRole('button', { name: t.add }))
    fireEvent.click(screen.getByRole('button', { name: '取消选择' }))
    expect(screen.queryByRole('button', { name: t.preview })).toBeNull()
    expect(screen.queryByRole('button', { name: t.add })).toBeNull()
    expect(screen.getByLabelText('全选本页')).not.toBeChecked()
    expect(writes).toHaveLength(0)
    fireEvent.click(screen.getByLabelText('全选本页'))
    expect(screen.queryByRole('button', { name: t.transfer })).toBeNull()
    fireEvent.click(await screen.findByRole('button', { name: t.add }))
    fireEvent.change(screen.getByRole('combobox', { name: t.destination }), {
      target: { value: dest },
    })
    fireEvent.click(screen.getByRole('button', { name: t.preview }))
    expect(await screen.findByText(t.rights)).toBeVisible()
    expect(writes).toHaveLength(0)
    fireEvent.click(screen.getByRole('button', { name: t.confirm }))
    await waitFor(() => expect(screen.getByLabelText('分区甲')).not.toBeChecked())
    expect(screen.getByLabelText('分区乙')).toBeChecked()
    expect(writes).toEqual([
      {
        action: 'add',
        destination: dest,
        revision: 1,
        targets: results.map(({ material_id, version_no }) => ({ material_id, version_no })),
      },
    ])
  })
  it('个人版本的来源只能用原任务号定位，不能带上运行和文件摘要', async () => {
    const id = crypto.randomUUID(),
      task = crypto.randomUUID(),
      run = crypto.randomUUID()
    const doc = entry(id, 'uploaded', '原稿.md')
    const workspace = {
      task,
      run,
      revision: 3,
      version: 2,
      sha256: 'b'.repeat(64),
      incomplete: true,
    }
    const material = {
      ...doc.material,
      content_origin: 'output',
      provenance: { caller: 'knowbench', workspace },
    }
    search = new URLSearchParams({ material: id, version_no: '1' })
    vi.stubGlobal(
      'fetch',
      routes((url) => {
        if (url.includes(id + '?version_no=1')) return json({ ...doc, material })
        if (url.endsWith('/cross-app/links'))
          return json({
            app: 'knowbase',
            targets: { knowbench: { web_base_url: 'https://work.example' } },
          })
      }),
    )
    page(<LibraryWorkspace csrfToken={'c'.repeat(32)} />)
    const article = await screen.findByRole('article', { name: material.name })
    expect(
      within(article).getByText('个人知识第 1 版来自工作台交付修订 3，文件第 2 版'),
    ).toBeVisible()
    expect(within(article).getByText(messages.library.detail.partialDelivery)).toBeVisible()
    const link = await within(article).findByRole('link', {
      name: messages.library.detail.openDelivery,
    })
    expect(link.getAttribute('href')).toBe(
      'https://work.example/zh-CN/workbench?from=knowbase&ref=' + task,
    )
  })

  it.each([false, true])('仅历史成稿可收录，交件结果丢失按原号查回，存证=%s', async (evidence) => {
    const id = crypto.randomUUID()
    const copy = crypto.randomUUID()
    const doc = entry(id, 'output', '历史成果.pdf')
    const record = {
      ...doc,
      material: {
        ...doc.material,
        content_origin: 'output',
        provenance: {
          caller: evidence ? 'knowlab' : 'knowbench',
          evidence,
          task_ref: 'original-07',
        },
      },
    }
    search = new URLSearchParams({ material: id, version_no: '1' })
    let writes = 0
    let operation = ''
    const lookups: string[] = []
    vi.stubGlobal(
      'fetch',
      routes((url, init) => {
        if (url.includes(id + '?version_no=1')) return json(record)
        if (url.endsWith(id + '/convert')) {
          writes++
          operation = JSON.parse(String(init?.body)).operation
          throw new Error('lost reply')
        }
        if (url.includes('/conversion')) {
          const op = new URL(url, 'https://base.test').searchParams.get('operation')
          if (op) lookups.push(op)
          const saved = Boolean(op && op === operation)
          return json({
            source: id,
            version: 1,
            maximum: 'self',
            saved,
            available: saved ? [copy] : [],
          })
        }
      }),
    )
    page(<LibraryWorkspace csrfToken={'c'.repeat(32)} />)
    const article = await screen.findByRole('article', { name: doc.material.name })
    const button = { name: messages.library.convert.submit }
    if (!evidence) {
      const submit = await within(article).findByRole('button', button)
      expect(writes).toBe(0)
      fireEvent.click(submit)
      const link = await within(article).findByRole('link', { name: '查看个人版本（1）' })
      expect(link.getAttribute('href')).toContain('material=' + copy + '&version_no=1')
      expect(operation).toMatch(/^[a-f0-9-]{36}$/)
      expect(lookups).toContain(operation)
    } else {
      expect(within(article).queryByText(messages.library.convert.title)).toBeNull()
      expect(lookups).toHaveLength(0)
    }
    expect(within(article).queryByRole('button', button)).toBeNull()
    expect(writes).toBe(evidence ? 0 : 1)
  })

  it('翻页清除勾选，游标撤回重查首页，原版直达不依赖本页', async () => {
    const earlier = entry('past', 'purchased', '独立原件.pdf')
    const first = entry('a', 'uploaded', '第一份.pdf')
    const second = entry('b', 'uploaded', '第二份.pdf')
    search = new URLSearchParams('material=past&version_no=1')
    let starts = 0
    vi.stubGlobal(
      'fetch',
      routes((url) => {
        if (url.endsWith('materials/past?version_no=1')) return json(earlier)
        if (url.includes('/materials?')) {
          const cursor = new URL(url, 'https://base.test').searchParams.get('cursor')
          if (cursor === 'stale') return json({ code: 'cursor_expired' }, 409)
          if (cursor === 'next') return json(shelf([second], 'stale', 3))
          starts++
          return json(shelf([first], 'next', 3))
        }
      }),
    )
    page(<LibraryWorkspace csrfToken="csrf" />)
    expect(await screen.findByRole('article', { name: earlier.material.name })).toBeVisible()
    fireEvent.click(await screen.findByLabelText('全选本页'))
    expect(screen.getByLabelText(first.material.name)).toBeChecked()
    fireEvent.click(screen.getByRole('button', { name: '下一页' }))
    expect(await screen.findByLabelText(second.material.name)).not.toBeChecked()
    expect(screen.queryByRole('button', { name: '删' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '下一页' }))
    expect(await screen.findByText(messages.library.shelf.restarted)).toBeVisible()
    expect(await screen.findByLabelText(first.material.name)).not.toBeChecked()
    expect(starts).toBe(2)
  })

  it.each([true, false])('从搜索返回时重查原页，游标有效 %s', async (valid) => {
    const first = entry('a', 'uploaded', '本期.pdf')
    const second = entry('b', 'uploaded', '前期.pdf')
    let reads = 0
    vi.stubGlobal(
      'fetch',
      routes((url) => {
        const params = new URL(url, 'https://base.test').searchParams
        if (url.includes('/methods?'))
          return json({ items: [], total: 0, classification_pending: 0, next_cursor: null })
        if (!url.includes('/materials?')) return
        if (params.has('q')) return json(shelf([]))
        if (!params.has('cursor')) return json(shelf([first], 'next', 2))
        expect(params.get('cursor')).toBe('next')
        reads++
        return reads === 1 || valid
          ? json(shelf([second], null, 2))
          : json({ code: 'cursor_expired' }, 409)
      }),
    )
    page(<LibraryWorkspace csrfToken="csrf" />)
    await screen.findByLabelText(first.material.name)
    fireEvent.click(screen.getByRole('button', { name: '下一页' }))
    fireEvent.click(await screen.findByLabelText(second.material.name))
    fireEvent.change(screen.getByRole('searchbox', { name: '搜索知识、工具方法和专家方法' }), {
      target: { value: '披露' },
    })
    fireEvent.click(screen.getByRole('button', { name: '搜索个人库' }))
    expect(screen.queryByLabelText(second.material.name)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '清空搜索' }))
    if (!valid) {
      expect(await screen.findByText(messages.library.shelf.restarted)).toBeVisible()
      expect(screen.queryByLabelText(second.material.name)).toBeNull()
    }
    expect(await screen.findByLabelText((valid ? second : first).material.name)).not.toBeChecked()
    expect(reads).toBe(2)
  })

  it('没指定版本且有两版时必须选一版', async () => {
    const item = { ...ENTRIES[0], visible_version_count: 2 }
    search = new URLSearchParams({ material: item.material.material_id })
    vi.stubGlobal(
      'fetch',
      routes((url) => {
        if (url.endsWith('/materials/m-up')) return json(item)
        if (url.endsWith('/versions'))
          return json([item.version, { ...item.version, version_no: 2 }])
      }),
    )
    page(<LibraryWorkspace csrfToken="csrf" />)
    expect(await screen.findByRole('link', { name: 'v1' })).toHaveAttribute(
      'href',
      '/library?material=m-up&version_no=1',
    )
    expect(await screen.findByRole('link', { name: 'v2' })).toHaveAttribute(
      'href',
      '/library?material=m-up&version_no=2',
    )
    expect(screen.queryByRole('article')).toBeNull()
  })

  it('从本人行业目录跨三栏筛选，保留同名节点路径与待核数量', async () => {
    const calls: URL[] = []
    vi.stubGlobal(
      'fetch',
      routes((path) => {
        if (path.endsWith('/classification-branches'))
          return json({ revision: 3, services: { ind_0021: ['spc_0001'] } })
        const req = new URL(path, 'https://base.test')
        if (req.searchParams.has('classification')) calls.push(req)
        if (req.pathname.endsWith('/methods'))
          return json({ items: [], total: 0, classification_pending: 2, next_cursor: null })
        if (req.pathname.endsWith('/materials') && req.searchParams.has('classification'))
          return json(shelf([ENTRIES[0]]))
      }),
    )
    page(<LibraryWorkspace csrfToken="csrf" />)
    fireEvent.click(await screen.findByRole('button', { name: '按行业浏览' }))
    const tree = within(await screen.findByRole('navigation', { name: '我的行业' }))
    expect(tree.queryByText('非银行金融')).toBeNull()
    fireEvent.click(tree.getByRole('button', { name: '展开 银行' }))
    fireEvent.click(tree.getByRole('button', { name: '银行 / 授信评估' }))
    expect(await screen.findByRole('link', { name: '查看全部知识' })).toBeVisible()
    expect(await screen.findAllByText('另有 2 个方法版本的分类待核。')).toHaveLength(2)
    expect(calls.map((x) => x.searchParams.get('kind') ?? 'knowledge').sort()).toEqual([
      'expert',
      'knowledge',
      'tool',
    ])
    for (const req of calls)
      expect(JSON.parse(req.searchParams.get('classification')!)).toEqual({
        revision: 3,
        choices: [
          {
            industry: null,
            services: ['ind_0021'],
            specialties: ['spc_0001'],
            descendants: true,
            unclassified: false,
          },
        ],
      })
    const all = screen.getByRole('link', { name: '查看全部知识' })
    all.addEventListener('click', (e) => e.preventDefault(), { once: true })
    fireEvent.click(all)
    await waitFor(() => expect(calls).toHaveLength(4))
    expect(calls.at(-1)?.searchParams.get('classification')).toBe(
      calls[0].searchParams.get('classification'),
    )
    expect(screen.getByText(/银行 \/ 授信评估/)).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: '清空归属筛选' }))
    expect(screen.queryByText(/银行 \/ 授信评估/)).toBeNull()
  })
  it('个人库搜索分别查三类，关键词不写入链接，清空恢复原栏', async () => {
    const requests: URL[] = []
    search = new URLSearchParams({ category: 'uploaded' })
    vi.stubGlobal(
      'fetch',
      routes((url) => {
        const req = new URL(url, 'https://base.test')
        if (req.searchParams.get('q') !== '年报') return
        requests.push(req)
        if (req.pathname.endsWith('methods'))
          return json({ items: [], total: 0, classification_pending: 0, next_cursor: null })
        if (req.pathname.endsWith('materials')) return json(shelf([ENTRIES[0]]))
      }),
    )
    page(<LibraryWorkspace csrfToken="csrf" />)
    expect(within(screen.getByRole('banner')).getByRole('searchbox')).toBeVisible()
    const menu = screen.getByRole('button', { name: '资产菜单' })
    expect(menu).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(menu)
    expect(menu).toHaveAttribute('aria-expanded', 'true')
    const nav = screen.getByRole('navigation', { name: '资产类型' })
    expect(within(nav).getByRole('link', { name: '工具方法' })).toHaveAttribute(
      'href',
      '/library?method_kind=tool',
    )
    expect(within(nav).getByRole('link', { name: '专家方法' })).toHaveAttribute(
      'href',
      '/library?method_kind=expert',
    )
    fireEvent.keyDown(nav, { key: 'Escape' })
    expect(menu).toHaveFocus()
    expect(menu).toHaveAttribute('aria-expanded', 'false')
    fireEvent.change(screen.getByLabelText('知识排序'), { target: { value: 'name' } })
    fireEvent.click(screen.getByRole('button', { name: '卡片' }))
    fireEvent.change(screen.getByRole('searchbox', { name: '搜索知识、工具方法和专家方法' }), {
      target: { value: '年报' },
    })
    fireEvent.click(screen.getByRole('button', { name: '搜索个人库' }))
    const all = await screen.findByRole('link', { name: '查看全部知识' })
    expect(all).toHaveAttribute('href', '/library')
    expect(screen.getByRole('link', { name: '我的年报.pdf · v1' })).toHaveAttribute(
      'href',
      '/library?material=m-up&version_no=1&holding_id=' + ENTRIES[0].holding_id,
    )
    expect(requests.map((u) => u.searchParams.get('kind') ?? 'knowledge').sort()).toEqual([
      'expert',
      'knowledge',
      'tool',
    ])
    expect(requests.every((u) => u.searchParams.get('limit') === '3')).toBe(true)
    all.addEventListener('click', (event) => event.preventDefault(), { once: true })
    fireEvent.click(all)
    expect(await screen.findByLabelText(ENTRIES[0].material.name)).toBeVisible()
    expect(requests).toHaveLength(4)
    fireEvent.click(screen.getByRole('button', { name: '清空搜索' }))
    expect(replace).toHaveBeenCalledWith('/library?category=uploaded')
    expect(screen.getByRole('searchbox', { name: '搜索知识、工具方法和专家方法' })).toHaveValue('')
    expect(screen.getByLabelText('知识排序')).toHaveValue('name')
    expect(screen.getByRole('button', { name: '卡片' })).toHaveAttribute('aria-pressed', 'true')
  })
  it.each(['lost', 'revoked', 'conflict', 'reading'])(
    '核对阅读标记 %s，查回和另存不重放旧请求',
    async (mode) => {
      const t = messages.library.marks
      const id = crypto.randomUUID()
      const item = entry(id, 'uploaded', '笔记.txt')
      item.version.media_type = 'text/plain'
      const read_id = crypto.randomUUID()
      const mark_id = crypto.randomUUID()
      const reference = crypto.randomUUID()
      const writes: Record<string, unknown>[] = []
      let checks = 0
      const original = {
        mark_id,
        revision: 1,
        kind: 'highlight',
        start: 1,
        end: 2,
        note: '旧注',
        number: 1,
        sha256: item.version.sha256,
        sheet: 0,
        rendition: null,
      }
      search = new URLSearchParams({ material: id, version_no: '1' })
      vi.stubGlobal(
        'fetch',
        routes((url, init) => {
          if (url.includes('/library/materials?')) return json(shelf([item]))
          if (url.endsWith('/materials/' + id + '?version_no=1')) return json(item)
          if (url.endsWith('/versions')) return json([item.version])
          if (url.endsWith('/renditions')) return json([])
          if (url.endsWith('/reader'))
            return json({
              kind: 'lines',
              sha256: item.version.sha256,
              version_no: 1,
              read_id,
              offset: 0,
              sheet: 0,
              sheets: [''],
              columns: [],

              rows: [{ number: 1, values: ['甲📈乙'] }],
              scanned: 1,
              total: 1,
            })
          if (url.endsWith('/1/marks')) {
            if (checks) throw new Error('refresh unavailable')
            if (mode !== 'conflict' && mode !== 'reading') return json([])
            return json([writes.length ? { ...original, note: '先存', revision: 2 } : original])
          }
          if (url.endsWith('/cross-app/links'))
            return json({
              app: 'knowbase',
              targets: { knowbench: { web_base_url: 'https://work.example' } },
            })
          if (url.endsWith('/reading-references')) {
            writes.push(JSON.parse(String(init?.body)))
            throw new Error('lost response')
          }
          if (url.includes('/reading-references/' + writes[0]?.operation)) {
            checks++
            expect(init?.method).toBe(url.endsWith('/withdraw') ? 'POST' : 'GET')
            return json({
              operation: writes[0].operation,
              reference,
              expires_at: new Date(Date.now() + 900000).toISOString(),
              withdrawn_at: url.endsWith('/withdraw') ? new Date().toISOString() : null,
            })
          }
          if (url.endsWith('/library/marks')) {
            const body = JSON.parse(String(init?.body))
            writes.push(body)
            if (mode === 'lost') throw new Error('lost')
            if (mode === 'revoked') return json({ code: 'not_found' }, 404)
            if (writes.length === 1) return json({ code: 'mark_changed' }, 409)
            return json({
              operation: body.operation,
              action: body.action,
              item_id: id,
              mark_id: crypto.randomUUID(),
              version_no: 1,
              revision: 1,
            })
          }
          if (url.endsWith('/marks/' + writes[0]?.operation)) {
            checks++
            return json({
              operation: writes[0].operation,
              action: 'bookmark',
              version_no: 1,
              item_id: id,
              mark_id,
              revision: 1,
            })
          }
        }),
      )
      page(<LibraryWorkspace csrfToken={'c'.repeat(32)} />)
      const click = async (name: string | RegExp) =>
        fireEvent.click(await screen.findByRole('button', { name }))
      await click(messages.library.reader.open)
      if (mode === 'reading') {
        const r = messages.library.readingOffer
        fireEvent.click(await screen.findByText(/我的阅读位置和标记/))
        await click(/保存划线及批注 · 原件/)
        fireEvent.click(await screen.findByText(r.title))
        expect(await screen.findByText('📈', { selector: 'blockquote' })).toBeVisible()
        fireEvent.change(screen.getByLabelText(r.purpose), { target: { value: 'work' } })
        await click(r.issue)
        await click(r.lookup)
        const link = await screen.findByRole('link', { name: r.open })
        expect(link).toHaveAttribute(
          'href',
          'https://work.example/zh-CN/dashboard?reading=' + reference + '&from=knowbase',
        )
        expect(link).toHaveAttribute('target', '_blank')
        expect(writes).toEqual([
          { read_id, start: 1, end: 2, number: 1, purpose: 'work', operation: expect.any(String) },
        ])
        await click(r.withdraw)
        expect(await screen.findByText(r.withdrawn)).toBeVisible()
        expect(screen.queryByRole('link', { name: r.open })).toBeNull()
        expect(checks).toBe(2)
        return
      }
      if (mode === 'conflict') {
        fireEvent.click(await screen.findByText(/我的阅读位置和标记/))
        await click(/保存划线及批注 · 原件/)
        fireEvent.change(await screen.findByLabelText(t.note), { target: { value: '本地' } })
        await click(t.edit)
        expect(await screen.findByText(/最新修订 2 · 先存/)).toBeVisible()
        expect(screen.getByLabelText(t.note)).toHaveValue('本地')
        await click(t.copy)
        await waitFor(() => expect(writes).toHaveLength(2))
        expect(writes[0]).toMatchObject({ action: 'edit', expected: 1, note: '本地', mark_id })
        expect(writes[1]).toMatchObject({
          action: 'highlight',
          expected: 0,
          read_id,
          start: 1,
          end: 2,
          note: '本地',
        })
        expect(writes[1].operation).not.toEqual(writes[0].operation)
        await waitFor(() => expect(screen.queryByLabelText(t.note)).toBeNull())
        return
      }
      await click(t.bookmark)
      if (mode === 'revoked') {
        expect(await screen.findByText(t.rejected)).toBeVisible()
        expect(screen.queryByText('甲📈乙')).toBeNull()
      } else {
        await screen.findByText(/办理结果待核/)
        const op = String(writes[0].operation)
        expect(new URL(window.location.href).searchParams.get('markOperation')).toBe(op)
        expect(screen.getByRole('button', { name: t.bookmark })).toBeDisabled()
        await click(t.lookup)
        expect(await screen.findByText(t.retry)).toBeVisible()
        expect(screen.getByText(new RegExp(op))).toHaveTextContent(/加书签.*修订 1/)
        expect(checks).toBe(1)
      }
      expect(writes).toHaveLength(1)
      expect(writes[0]).toMatchObject({ action: 'bookmark', read_id, number: 1 })
    },
  )
  it.each(['original', 'separate', 'denied', 'delegated', 'invalid'])(
    '正式更正须核具体版本，不自动查看或借用另一条依据 %s',
    async (mode) => {
      const event = crypto.randomUUID()
      const id = crypto.randomUUID(),
        old = crypto.randomUUID(),
        next = crypto.randomUUID()
      const delegated = mode === 'delegated'
      const row = {
        event,
        kind: 'publication',
        material_id: id,
        version_no: 1,
        read_id: delegated ? crypto.randomUUID() : null,
        holding_id: delegated ? null : old,
        revised:
          mode === 'separate' || mode === 'invalid'
            ? { version_no: mode === 'invalid' ? 3 : 2, holding_id: next }
            : null,
      }
      search = new URLSearchParams({ correction: event })
      let withdrawn = false
      const actions: string[] = []
      vi.stubGlobal(
        'fetch',
        routes((url, init) => {
          if (url.endsWith('/corrections/' + event)) {
            actions.push(init?.method ?? 'GET')
            return withdrawn ? json({}, 404) : json(row)
          }
          if (url.includes('/materials/')) actions.push('read')
        }),
      )
      page(<LibraryWorkspace csrfToken={'c'.repeat(32)} />)
      const t = messages.library.correction
      if (mode === 'invalid') {
        await screen.findByText(t.denied)
        expect(actions).toEqual(['GET'])
        return
      }
      await screen.findByText(/原发布方已更正资料第 1 版/)
      if (delegated) expect(screen.getByText(t.delegated)).toBeVisible()
      else
        expect(screen.getByRole('link', { name: '查看原引用 v1' })).toHaveAttribute(
          'href',
          '/library?material=' + id + '&version_no=1&holding_id=' + old,
        )
      const updated = screen.queryByRole('link', { name: '查看另行取得的更正版 v2' })
      if (mode === 'separate')
        expect(updated).toHaveAttribute(
          'href',
          '/library?material=' + id + '&version_no=2&holding_id=' + next,
        )
      else expect(updated).toBeNull()
      expect(actions).toEqual(['GET'])
      if (mode === 'denied') {
        withdrawn = true
        fireEvent.click(screen.getByText(t.retry))
        await screen.findByText(t.denied)
        expect(screen.queryByRole('link', { name: '查看原引用 v1' })).toBeNull()
        expect(actions).toEqual(['GET', 'GET'])
      }
    },
  )

  it.each(['valid', 'mismatch', 'delegated', 'revoked'])(
    '更正只按原号核实，明确选版才查阅 %s',
    async (mode) => {
      const event = crypto.randomUUID(),
        id = crypto.randomUUID()
      const item = entry(id, 'purchased', '更正原件.pdf')
      const row = {
        event,
        kind: 'table',
        read_id: crypto.randomUUID(),
        material_id: id,
        holding_id: mode === 'delegated' ? null : item.holding_id,
        version_no: 1,
        previous: 2,
        replacement: 1,
        current: 1,
      }
      const reads: number[] = []
      let denied = false,
        opened = 0
      search = new URLSearchParams({ correction: event })
      vi.stubGlobal(
        'fetch',
        routes((url, init) => {
          if (url.endsWith('/corrections/' + event))
            return denied
              ? json({}, 404)
              : json({ ...row, event: mode === 'mismatch' ? crypto.randomUUID() : event })
          if (url.includes('/materials/')) opened++
          if (url.endsWith('/materials/' + id + '?version_no=1&holding_id=' + item.holding_id))
            return json(item)
          if (url.endsWith('/renditions?holding_id=' + item.holding_id))
            return json(
              [1, 2].map((n) => ({
                kind: 'table',
                processor: 'knowfeed',
                indexes: {},
                processor_version: '3',
                status: 'ready',
                detail: {},
                created_at: item.version.created_at,
                ready_at: item.version.created_at,
                current: n === 1,
                rendition_no: n,
                sha256: String(n).repeat(64),
              })),
            )
          if (url.endsWith('/facts?holding_id=' + item.holding_id)) {
            const q = JSON.parse(String(init?.body))
            expect(q.table_sha256).toBe(String(q.rendition_no).repeat(64))
            reads.push(q.rendition_no)
            return json({}, 403)
          }
        }),
      )
      page(<LibraryWorkspace csrfToken={'c'.repeat(32)} />)
      const t = messages.library.correction
      if (mode === 'mismatch' || mode === 'delegated') {
        await screen.findByText(mode === 'mismatch' ? t.denied : t.delegated)
        expect(opened).toBe(0)
        return
      }
      await screen.findByText(item.material.name)
      expect(reads).toEqual([])
      if (mode === 'revoked') {
        denied = true
        fireEvent.click(screen.getByText(t.retry))
        await screen.findByText(t.denied)
        expect(screen.queryByText(item.material.name)).toBeNull()
        expect(reads).toEqual([])
        return
      }
      fireEvent.click(screen.getByText('查看原表格 v2'))
      await waitFor(() => expect(reads).toEqual([2]))
      fireEvent.click(screen.getByText('查看本次更正 v1'))
      await waitFor(() => expect(reads).toEqual([2, 1]))
    },
  )

  it('从所选表格修订追到原样行，返回后保持定位，错误凭据不能展示结果', async () => {
    const item = entry('m-only', 'purchased', '汇总.pdf')
    const t = messages.library.reader
    const f = messages.library.facts
    const offer = messages.library.readingOffer
    const offered: { operation: string }[] = []
    const citation = crypto.randomUUID()
    const pin = item.holding_id
    const meta = {
      kind: 'table',
      processor: 'knowfeed',
      indexes: {},
      processor_version: '3',
      status: 'ready',
      detail: {},
      created_at: item.version.created_at,
      ready_at: item.version.created_at,
    }
    const standard = {
      id: crypto.randomUUID(),
      number: 1,
      label: '营业收入',
      code: 'IS.REVENUE',
      value: '50000.0000',
      unit: '元',
      currency: 'CNY',
      period_end: '2025-12-31',
      duration: 'year',
      consolidation: 'parent',
      page: null,
      row_no: null,
      sheet: null,
      cell: null,
      statement_label: null,
      rule: 'sum',
      chart_version: 2,
      meaning: {
        available: false,
        name: '一般企业营业收入',
        revision: 1,
        pin: {
          role: crypto.randomUUID(),
          publication: crypto.randomUUID(),
          version: crypto.randomUUID(),
          dimensions: [{ axis: crypto.randomUUID(), field: 'consolidation', value: 'group' }],
          digest: 'f'.repeat(64),
        },
      },
      unit_verified: true,
      label_parts: [],
      unit_source: null,
      mapping_issue: null,
    }
    const raw = {
      ...standard,
      id: crypto.randomUUID(),
      label: '原表收入',
      code: null,
      rule: null,
      chart_version: null,
      meaning: null,
      value: '5',
      unit: '万元',
      row_no: 52,
      page: 3,
      unit_source: 'statement_page',
      label_parts: [
        [2, 51, '原表'],
        [3, 52, '收入'],
      ],
    }
    search = new URLSearchParams('material=m-only&version_no=1&holding_id=' + pin)
    const requests: unknown[] = []
    vi.stubGlobal(
      'fetch',
      routes((url, init) => {
        if (url.includes('/library/materials?')) return json(shelf([item]))
        if (url.endsWith('/materials/m-only?version_no=1&holding_id=' + pin)) return json(item)
        if (url.endsWith('/versions')) return json([item.version])
        if (url.endsWith('/renditions?holding_id=' + pin))
          return json(
            [1, 2].map((n) => ({
              ...meta,
              current: n === 1,
              rendition_no: n,
              sha256: String(n).repeat(64),
            })),
          )
        if (url.endsWith('/reading-references')) {
          const point = JSON.parse(String(init?.body))
          offered.push(point)
          return json({
            operation: point.operation,
            reference: citation,
            expires_at: new Date(Date.now() + 60000).toISOString(),
            withdrawn_at: null,
          })
        }
        if (url.endsWith('/reading-references/' + offered.at(-1)?.operation + '/withdraw')) {
          return json({
            operation: offered.at(-1)?.operation,
            reference: citation,
            expires_at: new Date(Date.now() + 60000).toISOString(),
            withdrawn_at: new Date().toISOString(),
          })
        }
        if (url.endsWith('/facts?holding_id=' + pin)) {
          const q = JSON.parse(String(init?.body))
          requests.push(q)
          return json({
            read_id: crypto.randomUUID(),
            holding_id: q.rendition_no === 1 ? pin : crypto.randomUUID(),
            version_no: 1,
            sha256: item.version.sha256,
            rendition_no: q.rendition_no,
            table_sha256: q.table_sha256,
            processor_version: '3',
            quality_passed: null,
            checks: [
              {
                check: 'assets_equal_liabilities_plus_equity',
                period_end: '2025-12-31',
                consolidation: 'consolidated',
                passed: null,
                diff: null,
                missing: ['BS.TOTAL_EQUITY'],
                issues: ['currency'],
                rows: { 'BS.TOTAL_ASSETS': [3] },
              },
            ],
            layer: q.layer,
            source_of: q.source_of,
            scanned: 1,
            total: 1,
            offset: 0,
            next_cursor: null,
            rows: [
              q.layer === 'raw'
                ? q.source_of
                  ? raw
                  : {
                      ...raw,
                      unit: '元、万元',
                      currency: 'XXX',
                      unit_verified: false,
                      unit_source: 'conflict',
                      mapping_issue: 'unit',
                    }
                : standard,
            ],
          })
        }
      }),
    )
    page(<LibraryWorkspace csrfToken={'c'.repeat(32)} />)
    fireEvent.click(await screen.findByRole('button', { name: t.open }))
    const picker = await screen.findByRole('combobox', { name: t.method })
    const pick = (n: number) =>
      fireEvent.change(picker, { target: { value: 'table-' + n + '-' + String(n).repeat(64) } })
    expect(
      within(picker)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual([
      t.choose,
      messages.library.readings.table + ' · v1 · ' + t.selected,
      messages.library.readings.table + ' · v2 · ' + t.history,
    ])
    pick(1)
    const click = async (name: string) =>
      fireEvent.click(await screen.findByRole('button', { name }))
    fireEvent.click(await screen.findByText(f.checks.title))
    expect(screen.getByText(f.checks.incomplete)).toBeVisible()
    expect(screen.getByText(f.checks.currency)).toBeVisible()
    expect(screen.getByText(/缺少字段 BS.TOTAL_EQUITY/)).toBeVisible()
    await click(f.chart)
    expect(screen.getByText(t.skip)).toBeVisible()
    await click(t.table)
    await click('50000 查看出处')
    async function cite(id: string) {
      const detail = within(screen.getByRole('region', { name: f.position }))
      fireEvent.click(detail.getByText(offer.citeMember))
      await click(offer.issue)
      await click(offer.withdraw)
      await click(offer.close)
      expect(offered.at(-1)).toEqual({
        operation: expect.any(String),
        read_id: expect.any(String),
        number: 1,
        row_id: id,
        purpose: 'chat',
      })
    }
    await cite(standard.id)
    expect(screen.getByText(f.checkDefinition)).toBeVisible()
    expect(screen.getByText(new RegExp(standard.meaning.pin.publication))).toBeVisible()
    fireEvent.click(screen.getByText(f.traceDefinition))
    expect(screen.getByText(/合并范围 = group/)).toBeVisible()
    expect(screen.getByRole('region', { name: f.position })).toHaveFocus()
    await click(f.locate)
    expect(screen.getByRole('button', { name: '50000 查看出处' })).toHaveFocus()
    await click('50000 查看出处')
    await click(f.lookup)
    expect(await screen.findByText('原表收入')).toBeVisible()
    expect(screen.getByText(/第 52 行/)).toBeVisible()
    await click('5 查看出处')
    await cite(raw.id)
    expect(offered).toHaveLength(2)
    expect(screen.getByText('单位来自本表表头')).toBeVisible()
    expect(screen.getByText(/第 2 页 · 第 51 行 · 原表/)).toBeVisible()
    expect(requests.at(-1)).toMatchObject({
      layer: 'raw',
      source_of: standard.id,
      table_sha256: '1'.repeat(64),
    })
    await click(f.back)
    expect(await screen.findByRole('button', { name: '50000 查看出处' })).toHaveFocus()
    fireEvent.change(screen.getByRole('combobox', { name: f.layer }), { target: { value: 'raw' } })
    await click('5 查看出处')
    expect(screen.getByText('表头标注相互冲突')).toBeVisible()
    expect(screen.getByRole('region', { name: f.position })).toHaveTextContent(
      '币种待核 · 元、万元',
    )
    expect(screen.getByText('单位缺少依据或与目标字段不符，已保留原值。')).toBeVisible()
    await click(f.chart)
    expect(screen.getByText(t.skip)).toBeVisible()
    pick(2)
    expect(await screen.findByText(t.preserve)).toBeVisible()
    expect(await screen.findByRole('button', { name: t.reload })).toBeVisible()
    expect(screen.queryByText('50000')).toBeNull()
  })

  it.each(['断线', '索引缺失', '结果为零'])(
    '本版原文查找覆盖 %s，原号查回不再派发',
    async (mode) => {
      const t = messages.library.reader
      const item = entry('doc', 'uploaded', '文字.txt')
      item.version.media_type = 'text/plain'
      search = new URLSearchParams('material=doc&version_no=1')
      const requests: string[] = []
      let original = ''
      const reply = (value: string, read_id: string = crypto.randomUUID()) =>
        json({
          kind: 'lines',
          rendition: null,
          sha256: item.version.sha256,
          version_no: 1,
          sheet: 0,
          sheets: [''],
          columns: [],

          rows: value ? [{ number: 1, values: [value] }] : [],
          read_id,
          offset: 0,
          scanned: 1,
          total: value ? 1 : 0,
        })
      vi.stubGlobal(
        'fetch',
        routes((url, init) => {
          if (url.includes('/library/materials?')) return json(shelf([item]))
          if (url.endsWith('/materials/doc?version_no=1')) return json(item)
          if (url.endsWith('/versions')) return json([item.version])
          if (url.endsWith('/renditions')) return json([])
          if (url.endsWith('/reader')) {
            const q = JSON.parse(String(init?.body))
            if (!q.term) return reply('原件第一行')
            requests.push(String(init?.method))
            original = q.search_id
            if (mode === '断线') throw Error('lost')
            if (mode === '索引缺失') return json({ code: 'index_unavailable' }, 503)
            return reply('', original)
          }
          if (url.endsWith('/reader/' + original)) {
            requests.push(String(init?.method))
            return requests.length === 2
              ? reply('命中第一行', original)
              : json({ code: 'not_found' }, 404)
          }
        }),
      )
      page(<LibraryWorkspace csrfToken={'c'.repeat(32)} />)
      fireEvent.click(await screen.findByRole('button', { name: t.open }))
      await screen.findByText('原件第一行', { selector: '[data-reading-number]' })
      fireEvent.change(screen.getByLabelText(t.find), { target: { value: '第一行' } })
      fireEvent.click(screen.getByRole('button', { name: t.submit }))
      await waitFor(() => expect(original).toMatch(/^[0-9a-f-]{36}$/))
      expect(await screen.findByText(new RegExp(original))).toBeVisible()
      expect(screen.queryByText('原件第一行')).toBeNull()
      if (mode === '断线') {
        fireEvent.click(screen.getByRole('button', { name: t.recall }))
        expect(
          await screen.findByText('命中第一行', { selector: '[data-reading-number]' }),
        ).toBeVisible()
        expect(requests).toEqual(['POST', 'GET'])
        fireEvent.click(screen.getByRole('button', { name: t.recall }))
        expect(await screen.findByText(/上次回执已交回 v1 的 1 项结果/)).toBeVisible()
        expect(screen.getByText(new RegExp(original))).toBeVisible()
        expect(screen.queryByText('命中第一行')).toBeNull()
        expect(requests).toEqual(['POST', 'GET', 'GET'])
      } else if (mode === '索引缺失') {
        expect(screen.getByText(messages.library.errors.index_unavailable)).toBeVisible()
        fireEvent.click(screen.getByRole('button', { name: t.direct }))
        expect(
          await screen.findByText('原件第一行', { selector: '[data-reading-number]' }),
        ).toBeVisible()
        expect(requests).toEqual(['POST'])
      } else {
        expect(screen.queryByText(messages.library.errors.index_unavailable)).toBeNull()
        expect(screen.getByRole('button', { name: t.reset })).toBeVisible()
        expect(requests).toEqual(['POST'])
      }
    },
  )
  it('选择指定加工修订，保留不连续的原页码，错版不能沿用预览', async () => {
    const item = entry('doc', 'uploaded', '采集原件.pdf')
    const t = messages.library.reader
    const selection = { kind: 'pages', rendition_no: 2, sha256: 'b'.repeat(64) }
    const meta = {
      ...selection,
      current: false,
      processor: 'knowfeed',
      indexes: {},
      processor_version: '1',
      status: 'ready',
      detail: {},
      created_at: item.version.created_at,
      ready_at: item.version.created_at,
    }
    search = new URLSearchParams('material=doc&version_no=1')
    const visited: unknown[] = []
    vi.stubGlobal(
      'fetch',
      routes((url, init) => {
        if (url.includes('/library/materials?')) return json(shelf([item]))
        if (url.endsWith('/materials/doc?version_no=1')) return json(item)
        if (url.endsWith('/versions')) return json([item.version])
        if (url.endsWith('/renditions'))
          return json([
            { ...meta, rendition_no: 1, sha256: 'a'.repeat(64) },
            meta,
            { ...meta, rendition_no: 3, status: 'failed' },
          ])
        if (url.endsWith('/reader')) {
          const q = JSON.parse(String(init?.body))
          visited.push(q.rendition)
          return json({
            kind: 'pages',
            rendition: selection,
            sha256: item.version.sha256,
            version_no: 1,
            sheet: 0,
            sheets: [''],
            columns: [],

            rows: [
              { number: 6, values: ['一箱'] },
              { number: 8, values: ['一斤'] },
            ],
            read_id: crypto.randomUUID(),
            offset: 0,
            scanned: 2,
            total: 2,
          })
        }
      }),
    )
    page(<LibraryWorkspace csrfToken={'c'.repeat(32)} />)
    fireEvent.click(await screen.findByRole('button', { name: t.open }))
    const picker = await screen.findByRole('combobox', { name: t.method })
    expect(visited).toEqual([])
    expect(within(picker).getAllByRole('option')).toHaveLength(3)
    fireEvent.change(picker, { target: { value: 'pages-2-' + selection.sha256 } })
    expect((await screen.findByText('一斤')).closest('li')).toHaveTextContent('第 8 页 · 一斤')
    expect(visited).toEqual([selection])
    expect(screen.getByText(t.unresolved)).toBeVisible()
    const nav = await screen.findByRole('button', { name: '本版目录' })
    const info = screen.getByRole('button', { name: '资料信息' })
    fireEvent.click(nav)
    const list = within(screen.getByRole('navigation', { name: '本版目录' }))
    expect(list.getByRole('button', { name: '第 8 页' })).toBeVisible()
    expect(list.queryByRole('button', { name: '第 7 页' })).toBeNull()
    fireEvent.click(list.getByRole('button', { name: '第 8 页' }))
    expect(
      screen.getByText('一斤', { selector: '[data-reading-number]' }).closest('li'),
    ).toHaveAttribute('aria-current', 'true')
    expect(await screen.findByLabelText('本页行号或页码')).toHaveValue('8')
    fireEvent.click(info)
    expect(screen.getByRole('region', { name: '资料信息' })).toBeVisible()
    fireEvent.click(info)
    expect(screen.queryByRole('region', { name: '资料信息' })).toBeNull()
    expect(visited).toEqual([selection])

    fireEvent.change(picker, { target: { value: 'pages-1-' + 'a'.repeat(64) } })
    expect(await screen.findByRole('button', { name: t.reload })).toBeVisible()
    expect(screen.queryByText(/一斤/)).toBeNull()
  })
  it.each(['reviewed', 'partial', 'pending'])(
    '原表选择报价对应的原行并校验逐条证据 %s',
    async (mode) => {
      const item = entry('q1', 'referenced', '市场首报.csv')
      item.material.mine = false
      item.material.content_origin = 'disclosure'
      item.holding.basis = 'reference'
      item.version.media_type = 'text/csv'
      const t = messages.library.reader
      const at = '2026-11-18T02:00:00Z'
      const pins = [2, 7].map((number, i) => ({
        number,
        values: [i ? '梨' : '苹果', '5.00', '元'],
        member:
          mode === 'pending' || (mode === 'partial' && i)
            ? undefined
            : {
                id: crypto.randomUUID(),
                fact: crypto.randomUUID(),
                observed_at: at,
                empty: false,
                corrected: i === 1,
              },
      }))
      search = new URLSearchParams('material=q1&version_no=1&holding_id=' + item.holding_id)
      vi.stubGlobal(
        'fetch',
        routes((url) => {
          if (url.includes('/library/materials?')) return json(shelf([item]))
          if (url.includes('/materials/q1?')) return json(item)
          if (url.endsWith('/versions')) return json([item.version])
          if (url.includes('/versions/1/renditions?')) return json([])
          if (url.includes('/versions/1/reader?'))
            return json({
              version_no: 1,
              sha256: item.version.sha256,
              columns: ['品种', '价格', '货币'],
              sheet: 0,
              sheets: [''],
              read_id: crypto.randomUUID(),
              offset: 0,
              scanned: 2,
              total: 2,
              kind: 'table',
              rows: pins,
              members:
                mode === 'pending'
                  ? 'pending'
                  : {
                      total: 2,
                      label: '单次报价',
                      value_column: 1,
                      unit_column: 2,
                      kind: 'quotation',
                      policy: '1',
                      digest: 'd'.repeat(64),
                      first: at,
                      last: at,
                      empty: 0,
                      omitted: 0,
                    },
            })
        }),
      )
      page(<LibraryWorkspace csrfToken={'c'.repeat(32)} />)
      fireEvent.click(await screen.findByRole('button', { name: t.open }))
      if (mode === 'partial') {
        expect(await screen.findByRole('button', { name: t.reload })).toBeVisible()
        expect(screen.queryByText('梨')).toBeNull()
        return
      }
      fireEvent.click(await screen.findByRole('button', { name: '梨' }))
      if (mode === 'reviewed') {
        const origin = screen.getByRole('button', { name: '查看出处 · 第 7 行' })
        fireEvent.click(origin)
        const details = screen.getByRole('region', { name: '本条出处' })
        expect(details).toHaveTextContent('价格')
        expect(details).toHaveTextContent('5.00 元')
        fireEvent.click(within(details).getByText('返回原行'))
        expect(origin).toHaveFocus()
        fireEvent.click(origin)
      }
      fireEvent.click(
        await screen.findByText(
          mode === 'reviewed' ? '引用这条' : messages.library.readingOffer.title,
        ),
      )
      expect(screen.getByText(/表 1 · 第 [27] 行/)).toHaveTextContent('表 1 · 第 7 行')
      if (mode === 'pending') expect(screen.getByText(/表内事实待核/)).toBeVisible()
      else {
        expect(screen.getByText(new RegExp(pins[1].member!.fact))).toBeVisible()
        expect(screen.getByText(/本次更正/)).toBeVisible()
      }
    },
  )
  it.each(['revoked', 'wrong-version'])(
    '按成交阅读本版，图表逐项回查，换页 %s 时清空原值和出处',
    async (mode) => {
      const item = entry('m-only', 'purchased', '报价.csv')
      const t = messages.library.reader
      item.version.media_type = 'text/csv'
      const pin = item.holding_id
      search = new URLSearchParams('material=m-only&version_no=1&holding_id=' + pin)
      const submitted: unknown[] = []
      vi.stubGlobal(
        'fetch',
        routes((url, init) => {
          if (url.includes('/library/materials?')) return json(shelf([item]))
          if (url.endsWith('/materials/m-only?version_no=1&holding_id=' + pin)) return json(item)
          if (url.endsWith('/versions')) return json([item.version])
          if (url.endsWith('/versions/1/renditions?holding_id=' + pin)) return json([])
          if (url.endsWith('/versions/1/reader?holding_id=' + pin)) {
            const req = JSON.parse(String(init?.body))
            submitted.push(req)
            if (req.offset && mode === 'revoked') return json({ code: 'not_found' }, 404)
            const rows = Array.from({ length: req.offset ? 1 : 20 }, (_, i) => ({
              number: i + 2 + req.offset,
              values: ['样本' + i, [null, '', '0', '-273.100'][i] ?? (i === 0 ? null : '5')],
            }))
            return json({
              version_no: req.offset ? 2 : 1,
              sha256: item.version.sha256,
              columns: ['主体', '价格（元）'],
              sheet: 0,
              sheets: [''],
              read_id: crypto.randomUUID(),
              offset: req.offset,

              scanned: 21,
              total: 21,
              kind: 'table',
              rows,
            })
          }
        }),
      )
      page(<LibraryWorkspace csrfToken={'c'.repeat(32)} />)
      const doc = within(await screen.findByRole('article', { name: item.material.name }))
      expect(await doc.findByRole('link', { name: '下载' })).toHaveAttribute(
        'href',
        expect.stringContaining('/versions/1/content?holding_id=' + pin),
      )
      expect(submitted).toHaveLength(0)
      fireEvent.click(doc.getByRole('button', { name: t.open }))
      fireEvent.change(await doc.findByRole('combobox', { name: t.show }), {
        target: { value: '1' },
      })
      expect(doc.getAllByText(t.skip)).toHaveLength(2)
      expect(doc.getByRole('button', { name: '0' })).toBeVisible()
      fireEvent.click(doc.getByRole('button', { name: '-273.100' }))
      expect(doc.getByText(/原值「-273.100」/)).toBeVisible()
      fireEvent.click(doc.getByText(messages.library.readingOffer.title))
      expect(doc.getByText(/表 1 · 第 5 行/)).toBeVisible()
      fireEvent.click(doc.getByRole('button', { name: t.next }))
      expect(await doc.findByRole('button', { name: t.reload })).toBeVisible()
      expect(doc.queryByText(/-273.100/)).toBeNull()
      expect(submitted).toEqual(
        [0, 20].map((offset) => expect.objectContaining({ sha256: item.version.sha256, offset })),
      )
    },
  )
  it('两笔交易都只给第 2 版，列表和详情都只算一个获准版本', async () => {
    const item = entry('m-only', 'purchased', '同版成交.csv')
    item.material.current_version = item.holding.version_no = item.version.version_no = 2
    search = new URLSearchParams('material=m-only&version_no=2')
    vi.stubGlobal(
      'fetch',
      routes((url) => {
        if (url.includes('/library/materials?')) return json(shelf([item]))
        if (url.endsWith('/materials/m-only?version_no=2')) return json(item)
        if (url.endsWith('/versions')) return json([item.version])
      }),
    )
    page(<LibraryWorkspace csrfToken={'c'.repeat(32)} />)
    const detail = await screen.findByRole('article', { name: item.material.name })
    expect(within(detail).getByText(/1 个内容版本/)).toBeVisible()
    expect(screen.getByText(/· 1 版/)).toBeVisible()
    expect(screen.getAllByRole('button', { name: item.material.name })).toHaveLength(1)
  })

  it.each(['exact', 'wrong kind', 'wrong id', 'conflict', 'lost'])(
    '方法原版回程 %s',
    async (mode) => {
      const id = '4bdb21a3-b4df-448e-a782-926310765030'
      const item = {
        id,
        method_id: 'e08fa971-6fb4-44cb-8a25-b2d9e2fefd2d',
        kind: 'tool',
        version: 1,
        digest: 'sha256:' + '1'.repeat(64),
        title: '两仓核验',
        classification: null,
        purpose: '复核明细',
        sources: ['market'],
        conflict: false,
        eligibility: 'unverified',
        updated_at: '2026-12-01T04:00:00Z',
      }
      search = new URLSearchParams({ method_kind: 'tool', method_holding: id })
      const req = routes((url) => {
        if (url.includes('/library/methods?'))
          return json({ items: [item], total: 1, next_cursor: null, classification_pending: 0 })
        if (url.endsWith('/methods/' + id))
          return mode === 'lost'
            ? json({}, 404)
            : json({
                ...item,
                id: mode === 'wrong id' ? item.method_id : id,
                kind: mode === 'wrong kind' ? 'expert' : 'tool',
                conflict: mode === 'conflict',
                inputs: ['订单号'],
                outputs: ['分仓库存明细'],
                conditions: [],
              })
      })
      vi.stubGlobal('fetch', req)
      page(<LibraryWorkspace csrfToken={'c'.repeat(32)} />)
      if (mode === 'exact') {
        expect(await screen.findByText('分仓库存明细')).toBeVisible()
        expect(screen.getByRole('link', { name: '核对本版取得依据' })).toHaveAttribute(
          'href',
          '/consents?view=received&authorization_id=' + id,
        )
        fireEvent.click(screen.getByRole('button', { name: '查看所持版本' }))
        await waitFor(() =>
          expect(req.mock.calls.some(([url]) => url.includes('method_id=' + item.method_id))).toBe(
            true,
          ),
        )
        fireEvent.change(screen.getByLabelText('确切版本号'), { target: { value: '2' } })
        fireEvent.click(screen.getByRole('button', { name: '按版查找' }))
        // 返回了不在本次条件内的版本，清单拒绝采用，原版详情仍可读。
        expect(await screen.findByRole('alert')).toHaveTextContent('暂时无法核实个人方法清单')
        expect(req.mock.calls.some(([url]) => url.includes('version=2'))).toBe(true)
        fireEvent.click(screen.getByRole('button', { name: '清除第 2 版筛选' }))
        await waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
        expect(screen.getByLabelText('确切版本号')).toHaveValue(null)
        expect(screen.getByText('分仓库存明细')).toBeVisible()
      } else {
        expect(await screen.findByRole('alert')).toBeVisible()
        expect(screen.queryByText('分仓库存明细')).toBeNull()
        expect(screen.queryByRole('link', { name: '核对本版取得依据' })).toBeNull()
      }
      expect(screen.queryByRole('button', { name: /执行|使用此版/ })).toBeNull()
      expect(req.mock.calls.every(([url]) => url.includes('/library/methods'))).toBe(true)
    },
  )

  it('按发布条件显示必填项，允许先存草稿，改动后保留不再适用的值', async () => {
    const item = entry('dim', 'uploaded', '研究.pdf')
    search = new URLSearchParams('material=dim&version_no=1')
    Object.assign(item.material.description, {
      doc_type: 'research_company',
      doc_class: 'research',
      classification_revision: 3,
      attributes: {},
    })
    vi.stubGlobal(
      'fetch',
      routes((url) => {
        if (url.endsWith('/vocabulary'))
          return json({
            ...VOCABULARY,
            attributes: VOCABULARY.attributes.map((r) =>
              r.code === 'rating'
                ? { ...r, required: true, when: { field: 'market', value: 'cn' } }
                : r,
            ),
          })
        if (url.includes('/library/materials?')) return json(shelf([item]))
        if (url.endsWith('/materials/dim?version_no=1')) return json(item)
        if (url.endsWith('/versions')) return json([item.version])
      }),
    )
    page(<LibraryWorkspace csrfToken={'c'.repeat(32)} />)
    const panel = within(await screen.findByRole('article', { name: '研究.pdf' }))
    expect(panel.queryByLabelText(/评级/)).toBeNull()
    const market = await panel.findByLabelText('市场')
    fireEvent.change(market, { target: { value: 'cn' } })
    const submit = panel.getByRole('button', { name: '核对并确认描述' })
    expect(submit).toBeDisabled()
    expect(panel.getByRole('button', { name: '核对草稿' })).toBeEnabled()
    fireEvent.change(panel.getByLabelText(/评级/), { target: { value: '增持' } })
    expect(submit).toBeEnabled()
    fireEvent.change(market, { target: { value: '' } })
    expect(submit).toBeDisabled()
    expect(panel.getByRole('button', { name: '移除评级' })).toBeVisible()
  })
  it('按版本复核旧归属，撤下服务行业时保留待处理专业', async () => {
    const item = entry('industry', 'uploaded', '原资料.pdf')
    search = new URLSearchParams('material=industry&version_no=1')
    Object.assign(item.material.description, {
      classification_revision: 2,
      industry: 'ind_0019',
      service_industries: ['ind_0021'],
      specialties: ['spc_0001'],
    })
    const writes: unknown[] = []
    const write = descriptionWrites('industry', writes, false)
    vi.stubGlobal(
      'fetch',
      routes((url, init) => {
        if (url.includes('/library/materials?')) return json(shelf([item]))
        if (url.endsWith('/materials/industry?version_no=1')) return json(item)
        if (url.endsWith('/versions')) return json([item.version])
        return write(url, init)
      }),
    )
    page(<LibraryWorkspace csrfToken={'c'.repeat(32)} />)
    const panel = within(await screen.findByRole('article', { name: item.material.name }))
    const save = panel.getByRole('button', { name: '核对并确认描述' })
    expect(save).toBeDisabled()
    fireEvent.click(panel.getByRole('button', { name: '已核对，使用当前分类' }))
    expect(save).toBeEnabled()
    expect(panel.getByDisplayValue('食品饮料')).toBeVisible()
    fireEvent.click(panel.getByRole('button', { name: '移除服务行业 银行' }))
    expect(save).toBeDisabled()
    fireEvent.click(panel.getByRole('button', { name: '移除专业 银行 / 授信评估' }))
    fireEvent.change(panel.getByLabelText('添加服务行业'), { target: { value: 'ind_0022' } })
    fireEvent.change(panel.getByLabelText('添加专业'), { target: { value: 'spc_0002' } })
    fireEvent.click(save)
    const accept = await panel.findByRole('button', { name: '保存并确认' })
    expect(writes).toHaveLength(0)
    fireEvent.click(accept)
    await waitFor(() =>
      expect(writes).toEqual([
        expect.objectContaining({
          classification_revision: 3,
          industry: 'ind_0019',
          service_industries: ['ind_0022'],
          specialties: ['spc_0002'],
        }),
      ]),
    )
  })
  it('编辑改类后保留行业，研究员须本人移除或改回后才能保存', async () => {
    const item = entry('disc', 'uploaded', '摘要.pdf')
    search = new URLSearchParams('material=disc&version_no=1')
    Object.assign(item.material.description, {
      doc_type: 'research_company',
      doc_class: 'research',
      industry: 'ind_0021',
      classification_revision: 3,
      attributes: { analysts: ['林冬'] },
    })
    const writes: unknown[] = []
    const write = descriptionWrites('disc', writes, true)
    vi.stubGlobal(
      'fetch',
      routes((url, init) => {
        if (url.includes('/library/materials?')) return json(shelf([item]))
        if (url.endsWith('/materials/disc?version_no=1')) return json(item)
        if (url.endsWith('/versions')) return json([item.version])
        return write(url, init)
      }),
    )
    page(<LibraryWorkspace csrfToken={'c'.repeat(32)} />)
    const section = within(await screen.findByRole('article', { name: item.material.name }))
    const kind = section.getByDisplayValue('公司研究')
    fireEvent.change(kind, { target: { value: 'annual_report' } })
    const save = section.getByRole('button', { name: '核对并确认描述' })
    expect(save).toBeDisabled()
    expect(section.getByRole('button', { name: '核对草稿' })).toBeDisabled()
    expect(section.getByText(/研究员.*林冬/)).toBeVisible()
    expect(section.getByDisplayValue('银行')).toBeVisible()
    fireEvent.change(kind, { target: { value: 'research_company' } })
    expect(section.getByDisplayValue('林冬')).toBeVisible()
    expect(save).toBeEnabled()
    fireEvent.change(kind, { target: { value: 'annual_report' } })
    fireEvent.click(section.getByRole('button', { name: '移除研究员' }))
    fireEvent.click(save)
    const accept = await section.findByRole('button', { name: '保存并确认' })
    expect(writes).toHaveLength(0)
    expect(accept).toBeDisabled()
    fireEvent.change(section.getByLabelText('改动身份字段的原因'), {
      target: { value: '核对封面标题' },
    })
    fireEvent.click(accept)
    await waitFor(() =>
      expect(writes).toEqual([
        expect.objectContaining({
          doc_type: 'annual_report',
          industry: 'ind_0021',
          classification_revision: 3,
          attributes: {},
          confirm: true,
        }),
      ]),
    )
  })
  it.each(['lost', 'other', 'origin', 'history', 'revoked'])(
    '描述复核只查原号，原出处与异号回执不得误认 %s',
    async (mode) => {
      const item = entry('rev', 'uploaded', '核对原归属.csv')
      search = new URLSearchParams('material=rev&version_no=1')
      const preview = comparison('rev')
      const history = ['history', 'revoked'].includes(mode)
      let operation = history ? crypto.randomUUID() : ''
      let writes = 0
      let reads = 0
      let down = false
      vi.stubGlobal(
        'fetch',
        routes((url, init) => {
          if (url.endsWith('/materials/rev?version_no=1'))
            return down ? json({}, mode === 'revoked' ? 403 : 503) : json(item)
          if (url.endsWith('/materials/rev/history')) {
            const past = { at: '2026-12-30T12:00:00Z', what: 'description', before: {}, after: {} }
            return json([
              { ...past, operation: null },
              { ...past, operation },
            ])
          }
          if (url.endsWith('/description/preview'))
            return json(
              mode === 'origin' ? { ...comparison('rev', true), blocked: 'origin' } : preview,
            )
          if (url.endsWith('/description/changes')) {
            writes++
            operation = JSON.parse(String(init?.body)).operation
            throw new TypeError()
          }
          if (operation && url.endsWith('/description/changes/' + operation)) {
            reads++
            if (reads === 1 && mode === 'lost') return json({}, 503)
            down = true
            return json({
              ...preview,
              operation: mode === 'other' ? crypto.randomUUID() : operation,
              confirmed: true,
              reason: null,
              revision: 1,
              decided_at: '2026-12-30T12:00:00Z',
            })
          }
        }),
      )
      page(<LibraryWorkspace csrfToken={'c'.repeat(32)} />)
      const section = within(await screen.findByRole('article', { name: item.material.name }))
      if (history) {
        fireEvent.click(section.getByRole('button', { name: /改动留痕/ }))
        fireEvent.click(await section.findByRole('button', { name: /查回描述回执/ }))
        await waitFor(() =>
          expect(screen.queryByRole('article', { name: item.material.name })).toBeNull(),
        )
        if (mode === 'revoked') expect(screen.queryByText(/已确认第 1 版描述/)).toBeNull()
        else expect(screen.getByText('描述操作号 ' + operation)).toBeVisible()
        expect(writes).toBe(0)
        expect(reads).toBe(1)
        return
      }
      fireEvent.click(section.getByRole('button', { name: '核对并确认描述' }))
      if (mode === 'origin') {
        expect(await section.findByText(/这份资料已有原始出处/)).toBeVisible()
        expect(section.queryByRole('button', { name: '保存并确认' })).toBeNull()
        expect(writes).toBe(0)
        return
      }
      fireEvent.click(await section.findByRole('button', { name: '保存并确认' }))
      const retry = await screen.findByRole('button', { name: '按原号查询描述' })
      expect(section.getByRole('button', { name: '核对并确认描述' })).toBeDisabled()
      expect(new URL(window.location.href).searchParams.get('descriptionOperation')).toBe(operation)
      expect(screen.queryByText(/已确认第 1 版描述/)).toBeNull()
      if (mode === 'lost') {
        fireEvent.click(retry)
        await waitFor(() =>
          expect(screen.queryByRole('article', { name: item.material.name })).toBeNull(),
        )
        expect(screen.getByText(/已确认第 1 版描述/)).toBeVisible()
        expect(screen.getByText('描述操作号 ' + operation)).toBeVisible()
      }
      expect(writes).toBe(1)
      expect(reads).toBe(mode === 'other' ? 1 : 2)
    },
  )
  it('待核归属不计入查全数量，保留清除入口', async () => {
    vi.stubGlobal(
      'fetch',
      routes((url) => {
        if (
          url.includes('/library/materials?') &&
          new URL(url, 'https://base.test').searchParams.has('classification')
        ) {
          return json({ ...shelf([]), overall: 2, classification_pending: 2 })
        }
        return undefined
      }),
    )
    page(<LibraryWorkspace csrfToken={'c'.repeat(32)} />)
    fireEvent.click(await screen.findByText('筛选行业和专业'))
    fireEvent.click(await screen.findByLabelText('未分类'))
    fireEvent.click(screen.getByRole('button', { name: '确定' }))
    expect(await screen.findByText(/另有 2 份分类待核/)).toBeVisible()
    expect(screen.queryByText(messages.library.shelf.noMatch)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '清空归属筛选' }))
    await waitFor(() => expect(screen.queryByText(/另有 2 份分类待核/)).toBeNull())
  })
  it('行业和专业按组筛选，清空后不发送旧选择', async () => {
    const seen: URLSearchParams[] = []
    vi.stubGlobal(
      'fetch',
      routes((url) => {
        if (url.includes('/library/materials?'))
          seen.push(new URL(url, 'https://base.test').searchParams)
        return undefined
      }),
    )
    page(<LibraryWorkspace csrfToken={'c'.repeat(32)} />)
    fireEvent.click(await screen.findByText('筛选行业和专业'))
    const first = within(await screen.findByRole('group', { name: '分类条件 1' }))
    fireEvent.change(first.getByLabelText('添加服务行业'), { target: { value: 'ind_0021' } })
    fireEvent.change(first.getByLabelText('按名称或路径找行业和专业'), {
      target: { value: '授信' },
    })
    expect(within(first.getByLabelText('添加专业')).queryByText(/投资研究/)).toBeNull()
    fireEvent.change(first.getByLabelText('添加专业'), { target: { value: 'spc_0001' } })
    fireEvent.click(first.getByLabelText('含下级'))
    fireEvent.click(screen.getByRole('button', { name: '或添加一组' }))
    const second = within(await screen.findByRole('group', { name: '分类条件 2' }))
    fireEvent.change(second.getByLabelText('添加服务行业'), { target: { value: 'ind_0022' } })
    fireEvent.change(second.getByLabelText('添加专业'), { target: { value: 'spc_0002' } })
    fireEvent.click(screen.getByRole('button', { name: '确定' }))
    await waitFor(() =>
      expect(JSON.parse(seen.at(-1)?.get('classification') ?? 'null')).toEqual({
        revision: 3,
        choices: [
          {
            industry: null,
            services: ['ind_0021'],
            specialties: ['spc_0001'],
            descendants: true,
            unclassified: false,
          },
          {
            industry: null,
            services: ['ind_0022'],
            specialties: ['spc_0002'],
            descendants: false,
            unclassified: false,
          },
        ],
      }),
    )
    fireEvent.click(screen.getByRole('button', { name: '清空归属筛选' }))
    await waitFor(() => expect(seen.at(-1)?.has('classification')).toBe(false))
    expect(seen.every((q) => !q.has('industry'))).toBe(true)
  })
  it('研究对象行业留在知识栏，叠加研报条件，换成年报仍保留行业', async () => {
    const seen: URLSearchParams[] = []
    vi.stubGlobal(
      'fetch',
      routes((url) => {
        if (url.includes('/library/materials?')) {
          seen.push(new URL(url, 'https://base.test').searchParams)
          return json({ ...shelf(ENTRIES), years: [2025, 2024] })
        }
        return undefined
      }),
    )
    page(<LibraryWorkspace csrfToken={'c'.repeat(32)} />)
    const click = async (name: string) =>
      fireEvent.click(await screen.findByRole('button', { name }))
    const set = async (name: string, value: string) =>
      fireEvent.change(await screen.findByLabelText(name), { target: { value } })
    await click('分类')
    await click('研报')
    await set('研究员', '林冬')
    await set('披露年份', '2025')
    await set('取得来源', 'upload')
    await waitFor(() => expect(seen.at(-1)?.get('basis')).toBe('upload'))
    fireEvent.click(await screen.findByLabelText('我的年报.pdf'))
    await click('筛选行业和专业')
    await set('研究对象行业', 'ind_0021')
    await click('确定')
    await waitFor(() => expect(seen.at(-1)?.has('classification')).toBe(true))
    const combined = seen.at(-1)!
    expect(Object.fromEntries(combined)).toMatchObject({
      doc_class: 'research',
      year: '2025',
      basis: 'upload',
      attributes: JSON.stringify({ revision: 3, values: { analysts: '林冬' } }),
    })
    expect(JSON.parse(combined.get('classification')!)).toEqual({
      revision: 3,
      choices: [
        {
          industry: 'ind_0021',
          services: [],
          specialties: [],
          descendants: false,
          unclassified: false,
        },
      ],
    })
    expect(seen.every((q) => !q.has('industry') && !q.has('limit'))).toBe(true)
    expect(await screen.findByLabelText('我的年报.pdf')).not.toBeChecked()
    const more = screen.getByText(/高级筛选/)
    expect(more).toHaveTextContent(/研究对象行业.*银行/)
    fireEvent.click(more)
    await click('研究对象行业')
    await set('研究对象行业', 'ind_0022')
    await click('取消')
    expect(seen.at(-1)).toBe(combined)
    expect(more).toHaveTextContent(/研究对象行业.*银行/)
    await click('公告')
    await click('移除并切换')
    await click('年报')
    await set('报告年度', '2024')
    await waitFor(() => expect(seen.at(-1)?.get('year')).toBe('2024'))
    expect(seen.at(-1)?.get('classification')).toBe(combined.get('classification'))
    expect(seen.at(-1)?.has('attributes')).toBe(false)
    const annual = seen.at(-1)
    await click('搜索个人库')
    expect(seen.at(-1)).toBe(annual)
    await set('搜索知识、工具方法和专家方法', '年报')
    await click('搜索个人库')
    await click('清空归属筛选')
    await waitFor(() => expect(seen.at(-1)?.has('classification')).toBe(false))
    await click('清空搜索')
    await waitFor(() => expect(seen.at(-1)?.toString()).toBe(annual?.toString()))
    await click('清空归属筛选')
    await waitFor(() => expect(seen.at(-1)?.has('classification')).toBe(false))
    expect(seen.at(-1)?.get('year')).toBe('2024')
    expect(screen.getByText(/高级筛选/)).not.toHaveTextContent(/银行|林冬/)
  })
  it('切换列表与卡片沿用本页及选择，确认移除后才按新分类查询', async () => {
    const urls: URLSearchParams[] = []
    vi.stubGlobal(
      'fetch',
      routes((url) => {
        if (url.includes('/library/materials?'))
          urls.push(new URL(url, 'https://base.test').searchParams)
        return undefined
      }),
    )
    page(<LibraryWorkspace csrfToken={'c'.repeat(32)} />)
    const click = async (name: string) =>
      fireEvent.click(await screen.findByRole('button', { name }))
    const set = async (label: string, value: string) =>
      fireEvent.change(await screen.findByLabelText(label), { target: { value } })
    expect(screen.getByRole('button', { name: '目录' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByRole('button', { name: '研报' })).toBeNull()
    await click('分类')
    expect(screen.queryByRole('button', { name: '未归档' })).toBeNull()
    await click('研报')
    await set('研究员', '林冬')
    await set('市场', 'cn')
    await set('盈利预测', 'initiation')
    await set('披露年份', '2025')
    await set('事项', 'results')
    await set('取得来源', 'upload')
    await waitFor(() =>
      expect(Object.fromEntries(urls.at(-1)!)).toMatchObject({
        doc_class: 'research',
        attributes: JSON.stringify({
          revision: 3,
          values: { analysts: '林冬', market: 'cn', forecast: 'initiation' },
        }),
        year: '2025',
        topic: 'results',
        basis: 'upload',
      }),
    )
    const count = urls.length
    fireEvent.click(await screen.findByLabelText('我的年报.pdf'))
    expect(screen.getByText('可用形式：原件、正文、按页文字')).toBeVisible()
    await click('卡片')
    expect(screen.getByText('可用形式：原件、正文、按页文字')).toBeVisible()
    expect(screen.getByLabelText('我的年报.pdf')).toBeChecked()
    await click('列表')
    expect(urls).toHaveLength(count)
    await click('公告')
    expect(screen.getByText(/研究员.*林冬/)).toBeVisible()
    expect(screen.getByText(/披露年份.*2025/)).toBeVisible()
    await click('保留原筛选')
    expect(screen.getByLabelText('研究员')).toHaveValue('林冬')
    expect(screen.getByLabelText('市场')).toHaveValue('cn')
    expect(screen.getByLabelText('盈利预测')).toHaveValue('initiation')
    expect(urls).toHaveLength(count)
    await click('公告')
    await click('移除并切换')
    await click('年报')
    await waitFor(() => expect(urls.at(-1)?.get('doc_type')).toBe('annual_report'))
    expect(urls.at(-1)?.has('year')).toBe(false)
    expect(urls.at(-1)?.has('attributes')).toBe(false)
    expect(urls.every((u) => !u.has('analyst'))).toBe(true)
    expect(urls.at(-1)?.get('topic')).toBe('results')
    expect(screen.getByLabelText('报告年度')).toHaveValue('')
    expect(screen.queryByLabelText('研究员')).toBeNull()
    expect(screen.getByLabelText('我的年报.pdf')).not.toBeChecked()
    await click('目录')
    expect(screen.getByRole('button', { name: '未归档' })).toBeVisible()
    await waitFor(() => expect(urls.at(-1)?.has('doc_type')).toBe(false))
    await click('分类')
    await waitFor(() => expect(urls.at(-1)?.get('doc_type')).toBe('annual_report'))
  })
  it('按本人的原持有查同版转发，更正提示不替换所选版', async () => {
    const item = entry('m-up', 'uploaded', '第一期.pdf')
    item.material.content_origin = 'disclosure'
    search = new URLSearchParams('material=m-up&version_no=1&holding_id=' + item.holding_id)
    vi.stubGlobal(
      'fetch',
      routes((url) => {
        if (url.includes('/library/materials?')) return json(shelf([item]))
        if (url.includes('/materials/m-up?')) return json(item)
        if (url.endsWith('/versions')) return json([item.version])
        if (url.endsWith('/versions/1/sources?holding_id=' + item.holding_id + '&page=0')) {
          const source = {
            issuer: '机构甲',
            publication: '独立编号乙',
            policy: '2',
            related: {
              kind: 'replaces',
              publication: '独立编号甲',
              revision: '三',
              edition: 'full',
            },
            revision: '甲',
            received: '2026-12-29T06:30:00Z',
          }
          return json({
            corrected: true,
            more: false,
            sources: [
              { ...source, decision: 'new', channel: 'primary' },
              { ...source, decision: 'forward', channel: 'relay' },
            ],
          })
        }
      }),
    )
    page(<LibraryWorkspace csrfToken={'c'.repeat(32)} />)
    const section = await screen.findByRole('region', { name: '第 1 版的出处' })
    expect(await within(section).findByText(/来源已更正/)).toBeInTheDocument()
    expect(section).toHaveTextContent('同版转发')
    expect(section).toHaveTextContent('relay')
    expect(section).toHaveTextContent('身份规则 · 修订 2')
    expect(section).toHaveTextContent('另行发布，替代独立编号甲')
    expect(section).toHaveTextContent('源版本 三')
    expect(within(section).queryByRole('link')).toBeNull()
    expect(section).not.toHaveTextContent('第 2 版')
  })

  it.each(['original', 'wrong version', 'wrong holding', 'revoked', 'ambiguous'])(
    '资料回程只开当前人获准的指定版 %s',
    async (mode) => {
      const first = entry('m-up', 'uploaded', '第一期.pdf')
      const latest = entry('m-up', 'uploaded', '第一期.pdf')
      first.material.current_version =
        latest.material.current_version =
        latest.version.version_no =
          2
      search = new URLSearchParams('material=m-up&version_no=1')
      if (mode === 'revoked' || mode === 'wrong holding')
        search.set('holding_id', '4bdb21a3-b4df-448e-a782-926310765030')
      if (mode === 'ambiguous') search.append('version_no', '2')
      const lookups: string[] = []
      vi.stubGlobal(
        'fetch',
        routes((url) => {
          if (url.includes('/library/materials?')) return json(shelf([latest]))
          if (url.includes('/materials/m-up?')) {
            lookups.push(url)
            if (mode === 'revoked') return json({ code: 'version_not_found' }, 404)
            return json(mode === 'original' || mode === 'wrong holding' ? first : latest)
          }
          if (url.endsWith('/versions')) return json([latest.version, first.version])
        }),
      )
      page(<LibraryWorkspace csrfToken={'c'.repeat(32)} />)
      if (mode === 'original') {
        const detail = await screen.findByRole('article', { name: first.material.name })
        expect(detail.querySelector('header')).toHaveTextContent('v1')
        expect(await within(detail).findByRole('link', { name: 'v1' })).toHaveAttribute(
          'aria-current',
          'page',
        )
        expect(within(detail).getByRole('link', { name: 'v2' })).toHaveAttribute(
          'href',
          '/library?material=m-up&version_no=2',
        )
      } else {
        expect(await screen.findByText(messages.library.shelf.notFound)).toBeInTheDocument()
        expect(screen.queryByRole('article')).not.toBeInTheDocument()
      }
      expect(lookups).toEqual(
        mode === 'ambiguous'
          ? []
          : [
              '/api/web/v1/library/materials/m-up?' +
                search.toString().slice('material=m-up&'.length),
            ],
      )
      fireEvent.click(await screen.findByRole('button', { name: latest.material.name }))
      expect(replace).toHaveBeenCalledWith(
        '/library?material=m-up&version_no=2&holding_id=' + latest.holding_id,
        { scroll: false },
      )
    },
  )

  it.each(['single', 'batch', 'filtered', 'review', 'interrupted'])(
    '只提交预览中列明的版本，丢包按号查回 %s',
    async (mode) => {
      const single = mode === 'single'
      const filtered = mode === 'filtered'
      const id = crypto.randomUUID(),
        other = crypto.randomUUID()
      const one = entry(id, 'uploaded', '第一份.pdf'),
        two = entry(other, 'uploaded', '第二份.pdf')
      one.version.version_no = 2
      one.material.current_version = 2
      one.holding.version_no = 2
      two.material.description.subject = '000858.SZ'
      const scope = {
        app: 'knowbench',
        visible: !single,
        targets: single
          ? [{ material_id: id, version_no: 1 }]
          : [
              ...(filtered ? [] : [{ material_id: id, version_no: 2 }]),
              { material_id: other, version_no: two.version.version_no },
            ],
      }
      const preview = {
        request: scope,
        checks: scope.targets.map(() => ({ state: 'change', revision: crypto.randomUUID() })),
        preview_id: crypto.randomUUID(),
        unchanged_grants: [
          {
            grant_id: crypto.randomUUID(),
            executor_app: 'knowbench',
            revision: 7,
            ref: 'signed-run-7',
            expires_at: '2027-01-01T00:00:00Z',
            reader_role: 'app',
          },
        ],
      }
      if (single) search = new URLSearchParams({ material: id })
      const previews: unknown[] = [],
        writes: Record<string, unknown>[] = [],
        lookups: string[] = []
      const continues: string[] = []
      const result = () => ({
        operation_id: writes[0].operation_id,
        request: scope,
        accepted_at: date,
        outcomes:
          single || filtered
            ? ['changed']
            : [
                'changed',
                mode === 'review'
                  ? 'review'
                  : mode === 'interrupted' && !continues.length
                    ? 'pending'
                    : 'changed',
              ],
      })
      const date = '2026-12-16T00:00:00Z'
      vi.stubGlobal(
        'fetch',
        routes((url, init) => {
          if (url.endsWith('/materials/' + one.material.material_id)) return json(one)
          if (url.includes('/library/materials?')) {
            const subject = new URL(url, 'https://base.test').searchParams.get('subject')
            return json(shelf(subject === '000858' ? [two] : [one, two]))
          }
          if (url.endsWith('/versions'))
            return json([{ ...one.version, version_no: 1 }, one.version])
          if (url.endsWith('/uses'))
            return json([
              {
                use: 'app:knowbench',
                version_no: 1,
                material_id: id,
                created_via: 'user',
                created_at: date,
              },
            ])
          if (url.endsWith('/display/preview')) {
            previews.push(JSON.parse(String(init?.body)))
            return json(preview)
          }
          if (url.endsWith('/display/decisions')) {
            writes.push(JSON.parse(String(init?.body)))
            if (single || mode === 'interrupted') throw new Error('lost')
            return json(result())
          }
          if (url.endsWith('/continue')) {
            continues.push(url)
            expect(init?.body).toBeUndefined()
            return json(result())
          }
          if (url.includes('/display/decisions/')) {
            lookups.push(url)
            return json(result())
          }
        }),
      )
      page(<LibraryWorkspace csrfToken={'c'.repeat(32)} />)
      const t = messages.library.display
      if (filtered) {
        fireEvent.click(await screen.findByLabelText('第一份.pdf'))
        fireEvent.change(screen.getByLabelText('主体'), { target: { value: '000858' } })
        await waitFor(() => expect(screen.queryByLabelText('第一份.pdf')).toBeNull())
        expect(await screen.findByLabelText('第二份.pdf')).not.toBeChecked()
        expect(screen.getByLabelText('全选本页')).not.toBeChecked()
        const name = t.toApp.replace('{app}', 'knowbench')
        expect(screen.queryByRole('button', { name })).toBeNull()
        expect(previews).toEqual([])
        fireEvent.click(screen.getByLabelText('全选本页'))
      } else if (!single) {
        for (const name of ['第一份.pdf', '第二份.pdf'])
          fireEvent.click(await screen.findByRole('checkbox', { name }))
      }
      const show = async () =>
        fireEvent.click(
          await screen.findByRole('button', {
            name: (single ? t.hide : t.toApp).replace('{app}', 'knowbench'),
          }),
        )
      await show()
      expect(await screen.findByText(/signed-run-7/)).toBeDefined()
      expect(previews).toEqual([scope])
      fireEvent.click(screen.getByRole('button', { name: t.cancel }))
      expect(writes).toEqual([])
      await show()
      fireEvent.click(await screen.findByRole('button', { name: t.confirm }))
      await waitFor(() => expect(writes).toHaveLength(1))
      expect(await screen.findByText(new RegExp(String(writes[0].operation_id)))).toBeDefined()
      expect(writes[0]).toEqual({
        request: scope,
        preview_id: preview.preview_id,
        checks: preview.checks,
        operation_id: expect.any(String),
      })
      expect(lookups).toHaveLength(single || mode === 'interrupted' ? 1 : 0)
      if (!single) {
        const selected = (name: string) => screen.getByRole('checkbox', { name })
        if (!filtered) await waitFor(() => expect(selected('第一份.pdf')).not.toBeChecked())
        if (mode === 'interrupted') {
          expect(selected('第二份.pdf')).toBeChecked()
          expect(
            screen.getByRole('button', { name: t.toApp.replace('{app}', 'knowbench') }),
          ).toBeDisabled()
          fireEvent.click(screen.getByRole('button', { name: t.continue }))
          await waitFor(() => expect(selected('第二份.pdf')).not.toBeChecked())
          expect(continues).toHaveLength(1)
        }
        if (mode === 'review') {
          expect(selected('第二份.pdf')).toBeChecked()
          expect(screen.getByText(new RegExp(t.review))).toBeInTheDocument()
        } else expect(selected('第二份.pdf')).not.toBeChecked()
        expect(writes).toHaveLength(1)
      }
      if (single) expect(lookups[0]).toContain(String(writes[0].operation_id))
      window.history.replaceState(null, '', '/')
    },
  )

  it.each(['uploaded', 'purchased'])(
    '按身份查原版读取回执，翻页沿用原范围 %s',
    async (category) => {
      const id = crypto.randomUUID()
      const item = entry(id, category, '资料.pdf')
      const owner = category === 'uploaded'
      const base = owner
        ? `/library/materials/${id}/reads?`
        : `/library/my-reads?material_id=${id}&`
      const path = base + 'version_no=1'
      const first = crypto.randomUUID()
      const second = crypto.randomUUID()
      const receipt = {
        receipt_id: first,
        reading: owner
          ? null
          : {
              kind: 'passages',
              rendition: { kind: 'pages', rendition_no: 3, sha256: 'c'.repeat(64) },
              positions: [{ page: 17, line: null, start: 10, end: 16 }],
            },
        material_id: id,
        at: '2026-12-16T12:00:00Z',
        version_no: 1,
        operation: 'content',
        app: 'knowbench',
        sha256: item.version.sha256,
        mine: !owner,
        reader_role: 'app',
        grant_id: owner ? null : crypto.randomUUID(),
        revision: owner ? null : 1,
        reference: null,
        purpose: null,
        process: owner ? null : 'session',
        method_call_id: null,
        function_call_id: null,
      }
      search = new URLSearchParams({ category, material: id })
      const urls: string[] = []
      vi.stubGlobal(
        'fetch',
        routes((url) => {
          if (url.endsWith('/materials/' + item.material.material_id)) return json(item)
          if (url.includes('/library/materials?')) return json(shelf([item]))
          if (url.endsWith('/cross-app/links'))
            return json({
              app: 'knowbase',
              targets: {
                knowbench: { web_base_url: 'https://work.example' },
              },
            })
          if (url.includes('reads')) {
            urls.push(url)
            if (urls.length === 1)
              return json({
                items: [owner ? { ...receipt, version_no: 2 } : { ...receipt, mine: false }],
                next_before: null,
              })
            if (url.endsWith(path)) return json({ items: [receipt], next_before: first })
            if (url.endsWith(base + 'version_no=all'))
              return json({
                items: [{ ...receipt, receipt_id: second, version_no: 2 }, receipt],
                next_before: null,
              })
            if (urls.length === 3 && url.endsWith(path + '&before=' + first))
              return json({}, owner ? 403 : 503)
            if (url.endsWith(path + '&before=' + first))
              return json({
                items: [{ ...receipt, receipt_id: second, version_no: 1 }],
                next_before: null,
              })
          }
        }),
      )
      page(<LibraryWorkspace csrfToken={'c'.repeat(32)} />)
      const t = messages.library.reads
      const open = await screen.findByRole('button', { name: new RegExp(owner ? t.title : t.mine) })
      expect(urls).toHaveLength(0)
      fireEvent.click(open)
      expect(await screen.findByText(messages.library.errors.contract_invalid)).toBeVisible()
      expect(screen.queryByText('回执 ' + first)).toBeNull()
      fireEvent.click(screen.getByRole('button', { name: t.reload }))
      expect(await screen.findByText('回执 ' + first)).toBeVisible()
      fireEvent.click(screen.getByText('回执 ' + first))
      const target = { name: messages.library.authorizations.openSession }
      if (owner) expect(screen.queryByRole('link', target)).toBeNull()
      else
        expect(await screen.findByRole('link', target)).toHaveAttribute(
          'href',
          `https://work.example/zh-CN/dashboard?material_use=${receipt.grant_id}.${id}.1&from=knowbase`,
        )
      if (owner) expect(screen.queryByText(/仅交回片段/)).toBeNull()
      else expect(screen.getByText(/仅交回片段 · 第 17 页第 11 至 16 字/)).toBeVisible()
      expect(screen.getByText((owner ? t.role.other : t.role.self) + ' · knowbench')).toBeVisible()
      fireEvent.click(screen.getByRole('button', { name: t.older }))
      const reload = await screen.findByRole('button', { name: t.reload })
      expect(screen.queryByText('回执 ' + first)).toBeNull()
      expect(screen.queryByRole('button', { name: t.older })).toBeNull()
      fireEvent.click(reload)
      fireEvent.click(await screen.findByRole('button', { name: t.older }))
      expect(await screen.findByText('回执 ' + second)).toBeVisible()
      expect(screen.getAllByText('回执 ' + first)).toHaveLength(1)
      expect(screen.queryByRole('button', { name: t.older })).toBeNull()
      expect(urls).toHaveLength(5)
      fireEvent.click(screen.getByRole('checkbox', { name: '显示这份资料所有版本的记录' }))
      await waitFor(() => expect(urls.at(-1)).toContain(base + 'version_no=all'))
      expect(await screen.findByText(/第 2 版 · 读原件/)).toBeVisible()
      expect(screen.getAllByText('回执 ' + first)).toHaveLength(1)
    },
  )
  it.each(['off', 'lost', 'stale'])('展示偏好按两种来源确认，换版或失联不重发 %s', async (mode) => {
    const t = messages.library.settings
    const changes: RequestInit[] = []
    let lookup = 0
    let record: typeof SELECTION | undefined
    vi.stubGlobal(
      'fetch',
      routes((url, init) => {
        if (record && url.endsWith('/display-preference?operation_id=' + record.operation_id)) {
          lookup++
          return lookup === 1 ? json({}, 503) : json(record)
        }
        if (!url.endsWith('/display-preference')) return
        if (init?.method === 'PUT') {
          changes.push(init)
          if (mode === 'stale') return json({ code: 'preview_changed' }, 409)
          record = { ...SELECTION, ...JSON.parse(String(init.body)), revision: 1 }
          return mode === 'lost' ? json({}, 503) : json(record)
        }
        return record ? json({}, 503) : json(INACTIVE)
      }),
    )
    page(<SettingsPanel csrfToken={'c'.repeat(32)} />)
    const click = async (name: string) =>
      fireEvent.click(await screen.findByRole('button', { name }))
    if (mode !== 'off') {
      const group = await screen.findByRole('group', { name: t.upload })
      fireEvent.click(within(group).getByLabelText('knowbench'))
    }
    await click(t.preview)
    expect(changes).toHaveLength(0)
    await click(t.confirm)
    if (mode === 'stale') {
      expect(await screen.findByText(t.conflict)).toBeVisible()
      expect(screen.queryByRole('button', { name: t.confirm })).toBeNull()
    } else {
      if (mode === 'lost') {
        expect(await screen.findByText(t.notFound)).toBeVisible()
        expect(window.location.href).toContain('preferenceOperation=' + record?.operation_id)
        await click(t.lookup)
        expect(lookup).toBe(2)
        expect(await screen.findByText(t.failed)).toBeVisible()
      }
      expect(await screen.findByText(new RegExp(t.saved))).toBeVisible()
      expect(screen.getByText(new RegExp(String(record?.operation_id)))).toBeVisible()
    }
    expect(changes).toHaveLength(1)
    expect(JSON.parse(String(changes[0].body))).toEqual({
      operation_id: expect.any(String),
      revision: 0,
      upload: mode === 'off' ? [] : ['knowbench'],
      collected: [],
    })
    expect((changes[0].headers as Record<string, string>)['X-CSRF-Token']).toBe('c'.repeat(32))
  })
  it('批量删除逐份预览并确认，第二份依赖有变时只重查剩下的资料', async () => {
    const ids = [crypto.randomUUID(), crypto.randomUUID()]
    const rows = ids.map((id, i) => entry(id, 'uploaded', i ? 'b.txt' : 'a.txt'))
    rows[1].material.description.subject = '000858.SZ'
    const deleted: string[] = []
    const at = '2027-01-01T16:00:00Z'
    const operations = new Set<string>()
    vi.stubGlobal(
      'fetch',
      routes((url, init) => {
        if (url.includes('/library/materials?')) return json(shelf(rows))
        if (url.endsWith('/removal')) {
          const material = url.split('/').at(-2)!
          const i = ids.findIndex((id) => id === material)
          const preview = (i ? (deleted.length >= 2 ? 'c' : 'b') : 'a').repeat(64)
          if (init?.method !== 'POST')
            return json({
              material,
              name: rows[i].material.name,
              preview,
              versions: [{ version: 1, size: 5, created: at, effects: ['purchase'] }],
              folders: [],
              policy_days: 30,
            })
          const body = JSON.parse(String(init.body))
          if (body.preview !== preview || operations.has(body.operation)) return json({}, 422)
          operations.add(body.operation)
          deleted.push(material)
          return deleted.length === 2
            ? json({ code: 'dependency_changed' }, 409)
            : json({
                operation: body.operation,
                record: body.operation,
                revision: 1,
                state: 'recycled',
                action: 'remove',
                at,
              })
        }
        return undefined
      }),
    )
    page(<LibraryWorkspace csrfToken={'c'.repeat(32)} />)
    fireEvent.click(await screen.findByRole('checkbox', { name: 'a.txt' }))
    fireEvent.change(screen.getByLabelText('主体'), { target: { value: '000858' } })
    expect(await screen.findByLabelText('全选本页')).not.toBeChecked()
    expect(screen.queryByRole('button', { name: '删' })).toBeNull()
    fireEvent.change(screen.getByLabelText('主体'), { target: { value: '' } })
    fireEvent.click(await screen.findByLabelText('全选本页'))
    fireEvent.click(screen.getByRole('button', { name: '删' }))
    await waitFor(() => expect(screen.getByRole('button', { name: '确认删除' })).toBeEnabled())
    fireEvent.click(screen.getByLabelText('a.txt'))
    fireEvent.click(screen.getByLabelText('a.txt'))
    expect(screen.queryByRole('button', { name: '确认删除' })).toBeNull()
    expect(deleted).toHaveLength(0)
    const run = async () => {
      fireEvent.click(screen.getByRole('button', { name: '删' }))
      const confirm = await screen.findByRole('button', { name: '确认删除' })
      await waitFor(() => expect(confirm).toBeEnabled())
      fireEvent.click(confirm)
    }
    await run()
    await waitFor(() => expect(deleted).toHaveLength(2))
    expect(screen.getByLabelText('a.txt')).not.toBeChecked()
    expect(screen.getByLabelText('b.txt')).toBeChecked()
    await run()
    await waitFor(() => expect(deleted).toEqual([ids[0], ids[1], ids[1]]))
  })
  it('opens the column and the material that a knowmart link points at', async () => {
    search = new URLSearchParams('category=purchased&material=m-buy')
    vi.stubGlobal('fetch', routes())
    page(<LibraryWorkspace csrfToken={'c'.repeat(32)} />)
    expect(await screen.findByRole('heading', { name: '买来的年报.pdf' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '我的年报.pdf' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '移除筛选 · 买来的' })).toBeVisible()
    // 买来的：没有「交给 knowmart」，有「绑给自用专家」；许可由系统定
    expect(screen.queryByText('交给 knowmart 待上架')).not.toBeInTheDocument()
    expect(screen.getByText('绑给自用专家')).toBeInTheDocument()
    expect(screen.getByText('采集来的、买来的、产出转来的由系统定，不能改。')).toBeInTheDocument()
  })

  it('降低许可时影响清单加载失败不能保存', async () => {
    const item = entry('m-up', 'uploaded', '资料.pdf')
    item.material.license = 'sale'
    search = new URLSearchParams('category=uploaded&material=m-up')
    vi.stubGlobal(
      'fetch',
      routes((url) => {
        if (url.endsWith('/materials/' + item.material.material_id)) return json(item)
        if (url.includes('/library/materials?')) return json(shelf([item]))
        if (url.endsWith('/impact')) return json({ code: 'request_failed' }, 503)
        return undefined
      }),
    )
    page(<LibraryWorkspace csrfToken={'c'.repeat(32)} />)
    const select = await screen.findByDisplayValue('可以出售')
    fireEvent.change(select, { target: { value: 'self' } })
    expect(await within(select.closest('section')!).findByRole('alert')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '改许可档' })).toBeDisabled()
  })
  it('首次只引导本人去设置，不在首页直接扩大展示', async () => {
    const fetcher = routes((url) =>
      url.endsWith('/display-preference') ? json(INACTIVE) : undefined,
    )
    vi.stubGlobal('fetch', fetcher)
    page(<LibraryWorkspace csrfToken={'c'.repeat(32)} />)
    expect(
      await screen.findByRole('link', { name: messages.library.shelf.defaultTitle }),
    ).toHaveAttribute('href', '/settings')
    expect(fetcher.mock.calls.filter(([, init]) => init?.method === 'PUT')).toHaveLength(0)
  })
})

describe('UploadPanel', () => {
  const recognition = {
    description: {
      subject: '600519.SH',
      doc_type: 'research_company',
      doc_class: 'research',
      period_start: null,
      period_end: null,
      disclosed_on: '2026-10-27',
      data_format: 'pdf',
      edition: 'full',
      topics: [],
      industry: null,
      classification_revision: null,
      service_industries: [],
      specialties: [],
      language: 'zh',
      attributes: { institution: '中信证券' },
    },
    fields: ['subject', 'doc_type', 'attributes.institution'],
    rules_version: 1,
    read_first_page: true,
  }

  const direct = 'a'.repeat(64)
  const sourceUrl = '/api/web/v1/cross-app/uploads/' + direct
  const source = {
    app: 'knowbench',
    expires: '2099-01-01T00:00:00Z',
    prefill: { doc_type: 'annual_report', subject: '600519.SH', edition: 'full' },
    return_url: 'https://knowbench.example/back?ref=8e98d438-f9fe-4275-88c3-f9faa14ecbcc',
  }
  function transferFixture(
    mode:
      | 'new'
      | 'append'
      | 'append-changed'
      | 'append-lost'
      | 'unavailable'
      | 'paged'
      | 'lost'
      | 'changed' = 'new',
    rows = new Map<string, Record<string, unknown>>(),
  ) {
    const key = crypto.randomUUID()
    const sent: Record<string, unknown>[] = []
    const checked: string[] = []
    const failures: number[] = []
    vi.stubGlobal('crypto', webcrypto)
    vi.stubGlobal(
      'fetch',
      routes((url, init) => {
        if (url === sourceUrl) return json(source)
        if (url.endsWith('/uploads')) return json([])
        if (!url.includes('/uploads/')) return
        const [batch, item, action] = url.split('/uploads/')[1].split('/')
        if (!item) {
          const failure = failures.shift()
          return failure ? json({ code: 'request_failed' }, failure) : json([...rows.values()])
        }
        if (!action) {
          const manifest = JSON.parse(String(init?.body))
          rows.set(item, {
            base: null,
            ...manifest,
            item,
            batch,
            missing: [0],
            part_size: 1000,
            returns: [],
            received: 0,
            state: 'transferring',
            receipt: null,
            expires_at: '2026-12-31T12:00:00Z',
          })
          return json(rows.get(item))
        }
        const entry = rows.get(item)!
        if (action === 'returns') {
          const body = JSON.parse(String(init?.body))
          sent.push(body)
          const [request] = entry.returns as {
            operation: string
            reply: unknown
            pending: boolean
          }[]
          expect(url.endsWith('/returns/' + request.operation)).toBe(true)
          request.pending = false
          request.reply = body
          return json({}, 503)
        }
        if (action === 'parts') {
          checked.push(String(entry.path))
          expect(init?.method).toBe('PUT')
          expect((init?.body as Blob).size).toBe(entry.size)
          Object.assign(entry, { received: entry.size, missing: [], state: 'ready' })
          return json(entry)
        }
        if (action.startsWith('review')) {
          const same = {
            material_id: key,
            version_no: mode === 'append-changed' && sent.length ? 2 : 1,
            name: entry.path,
            subject: null,
            doc_type: null,
            period_start: null,
            period_end: null,
            disclosed_on: null,
            edition: 'full',
            same_name: true,
            same_content: false,
            next_version: mode === 'append-changed' && sent.length ? 3 : 2,
            public: false,
          }
          const second = url.endsWith('page=1')
          return json({
            review: 'a'.repeat(64),
            recognition,
            more: mode === 'paged' && !second,
            candidates:
              mode === 'append-lost'
                ? [
                    {
                      ...same,
                      name: '旧名称.pdf',
                      same_name: false,
                      material_id: (entry.base as { material_id: string }).material_id,
                      version_no: 2,
                      next_version: 4,
                    },
                  ]
                : mode === 'append' || mode === 'append-changed'
                  ? [same]
                  : mode === 'paged'
                    ? [
                        second
                          ? same
                          : { ...same, same_content: true, next_version: null, name: '历史版.pdf' },
                      ]
                    : [],
          })
        }
        if (action === 'save') {
          const body = JSON.parse(String(init?.body))
          sent.push(body)
          if (mode === 'changed' || mode === 'append-changed')
            return json({ code: 'upload_review_changed' }, 409)
          const receipt = {
            action: body.action,
            material_id: body.material_id ?? key,
            version_no:
              mode === 'append-lost' ? 4 : body.action === 'append' ? body.expected_version + 1 : 1,
            folder: body.folder,
            process: body.process,
          }
          Object.assign(entry, { state: 'saved', receipt })
          return mode === 'lost' || mode === 'append-lost' ? json({}, 503) : json(receipt)
        }
      }),
    )
    const { container } = page(<UploadPanel csrfToken="csrf" />)
    const input = container.querySelector('input[type=file]') as HTMLInputElement
    return { container, input, sent, checked, key, failures }
  }

  it('补件丢回包后只查该项，保留已保存材料和补件号', async () => {
    const batch = crypto.randomUUID(),
      item = crypto.randomUUID()
    search = new URLSearchParams({ batch })
    const rows = new Map<string, Record<string, unknown>>()
    const request = {
      operation: crypto.randomUUID(),
      source: crypto.randomUUID(),
      kind: 'table',
      pending: true,
      reason: '请核实来源',
      reply: null,
    }
    rows.set(item, {
      batch,
      item,
      state: 'saved',
      path: 'original.pdf',
      size: 4,
      received: 4,
      missing: [],
      sha256: '0'.repeat(64),
      base: null,
      part_size: 1000,
      expires_at: '2026-12-31T12:00:00Z',
      returns: [request],
      receipt: {
        action: 'new',
        material_id: crypto.randomUUID(),
        version_no: 1,
        folder: null,
        process: false,
      },
    })
    const { sent, checked, failures } = transferFixture('new', rows)
    const t = messages.library.upload
    fireEvent.change(await screen.findByLabelText(t.supplement), {
      target: { value: '原表第三页' },
    })
    fireEvent.click(screen.getByRole('button', { name: t.sendSupplement }))
    const check = await screen.findByRole('button', { name: t.checkSupplement })
    expect(screen.queryByRole('button', { name: t.sendSupplement })).toBeNull()
    expect(screen.getByRole('link', { name: /查看已保存/ })).toBeVisible()
    fireEvent.click(check)
    await screen.findByText('原表第三页')
    expect(sent).toEqual([{ operation: expect.any(String), answer: '原表第三页' }])
    const proof = new RegExp(String(sent[0].operation))
    expect(screen.getByText(proof)).toBeVisible()
    failures.push(503, 403)
    const recover = screen.getByRole('button', { name: t.recover })
    fireEvent.click(recover)
    await screen.findByRole('alert')
    expect(screen.getByText(proof)).toBeVisible()
    expect(screen.getByText('原表第三页')).toBeVisible()
    fireEvent.click(recover)
    await waitFor(() => expect(screen.queryByText(proof)).toBeNull())
    expect(screen.queryByText('原表第三页')).toBeNull()
    expect(sent).toHaveLength(1)
    expect(checked).toEqual([])
  })

  it('原批含待查分片和不符项，保留已保存凭据，只查原号', async () => {
    const batch = crypto.randomUUID()
    search = new URLSearchParams({ batch })
    const rows = new Map<string, Record<string, unknown>>()
    for (const state of ['saved', 'unconfirmed', 'invalid']) {
      const item = crypto.randomUUID()
      rows.set(item, {
        batch,
        item,
        state,
        path: state + '.pdf',
        size: 4,
        received: state === 'saved' ? 4 : 0,
        missing: [],
        sha256: 'a'.repeat(64),
        base: null,
        part_size: 1000,
        returns: [],
        expires_at: '2026-12-31T12:00:00Z',
        receipt:
          state === 'saved'
            ? {
                action: 'new',
                material_id: crypto.randomUUID(),
                version_no: 1,
                folder: null,
                process: false,
              }
            : null,
      })
    }
    const { checked, sent } = transferFixture('new', rows)
    await screen.findByRole('link', { name: /查看已保存/ })
    expect(screen.getByText(messages.library.upload.unverified)).toBeVisible()
    expect(screen.getByText(/分片与原文件不符/)).toBeVisible()
    expect(screen.queryByText(messages.library.upload.resume)).toBeNull()
    expect(screen.getAllByRole('button', { name: messages.library.upload.remove })).toHaveLength(1)
    const pending = [...rows.values()].find((x) => x.state === 'unconfirmed')!
    Object.assign(pending, { state: 'ready', received: 4 })
    fireEvent.click(screen.getByRole('button', { name: messages.library.upload.check }))
    await waitFor(() => expect(screen.getByLabelText('选中 unconfirmed.pdf')).toBeEnabled())
    expect(screen.getByRole('link', { name: /查看已保存/ })).toBeVisible()
    expect([checked, sent]).toEqual([[], []])
  })

  it('批量预览限定选中行，保存不重传未选文件', async () => {
    const { input, sent, checked } = transferFixture()
    fireEvent.change(input, {
      target: { files: ['a.pdf', 'b.pdf', 'c.pdf'].map((name) => new File([name], name)) },
    })
    await waitFor(() => expect(screen.getByLabelText('选中 c.pdf')).toBeEnabled())
    fireEvent.change(screen.getByDisplayValue('600519.SH'), { target: { value: '300750.SZ' } })
    fireEvent.click(screen.getByLabelText('选中 b.pdf'))
    fireEvent.click(screen.getByRole('button', { name: messages.library.upload.copy }))
    const warning = screen.getByText(/用「a.pdf」的描述/)
    expect(warning.parentElement).toHaveTextContent('b.pdf')
    expect(warning.parentElement).not.toHaveTextContent('c.pdf')
    fireEvent.click(screen.getByRole('button', { name: messages.library.upload.apply }))
    fireEvent.click(screen.getByRole('button', { name: 'c.pdf' }))
    expect(screen.getByDisplayValue('600519.SH')).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: /保存所选无冲突项/ }))
    await waitFor(() => expect(sent).toHaveLength(1))
    expect(sent[0]).toMatchObject({ description: { subject: '300750.SZ', confirm: false } })
    expect(checked).toEqual(['a.pdf', 'b.pdf', 'c.pdf'])
    expect(await screen.findByRole('link', { name: /查看已保存/ })).toBeVisible()
  })

  it('比较跨页版本，更换候选清空旧选择', async () => {
    const { input } = transferFixture('paged')
    fireEvent.change(input, { target: { files: [new File(['file'], '同名研报.pdf')] } })
    const old = await screen.findByRole('radio', { name: /历史版.pdf/ })
    fireEvent.click(old)
    fireEvent.click(screen.getByRole('button', { name: messages.library.upload.next }))
    expect(await screen.findByRole('radio', { name: /同名研报.pdf/ })).not.toBeChecked()
    expect(screen.queryByRole('radio', { name: /历史版.pdf/ })).toBeNull()
  })

  it('从同名比对选择追加，冲突后查回仍显示原选择和当前版', async () => {
    const { input, sent, checked } = transferFixture('append-changed')
    fireEvent.change(input, { target: { files: [new File(['rev'], '资料.pdf')] } })
    fireEvent.click(await screen.findByRole('radio', { name: /资料.pdf.*第 2 版/ }))
    fireEvent.click(screen.getByLabelText(/免费提取正文/))
    fireEvent.click(screen.getByRole('button', { name: '上传' }))
    fireEvent.click(await screen.findByRole('button', { name: messages.library.upload.check }))
    const current = await screen.findByRole('radio', { name: /资料.pdf.*第 3 版/ })
    expect(current).not.toBeChecked()
    expect(screen.getByText(/从第 1 版发起，当前可比对的是第 2 版/)).toBeVisible()
    expect(screen.getByRole('button', { name: '上传' })).toBeDisabled()
    expect(screen.getByLabelText(/免费提取正文/)).not.toBeChecked()
    expect(checked).toEqual(['资料.pdf'])
    expect(sent).toHaveLength(1)
  })

  it('比较范围变化后查回保留本人改写的描述，须重新确认', async () => {
    const { input, sent, checked } = transferFixture('changed')
    fireEvent.change(input, { target: { files: [new File(['file'], 'a.pdf')] } })
    fireEvent.change(await screen.findByDisplayValue('600519.SH'), {
      target: { value: '300750.SZ' },
    })
    fireEvent.click(screen.getByLabelText(/描述无误，我确认/))
    fireEvent.click(screen.getByRole('button', { name: '上传' }))
    await waitFor(() => expect(screen.queryByRole('button', { name: '上传' })).toBeNull())
    fireEvent.click(screen.getByRole('button', { name: messages.library.upload.check }))
    expect(await screen.findByDisplayValue('300750.SZ')).toBeVisible()
    expect(screen.getByLabelText(/描述无误，我确认/)).not.toBeChecked()
    expect(checked).toEqual(['a.pdf'])
    expect(sent).toHaveLength(1)
  })

  it.each(['append-lost', 'unavailable'] as const)(
    '详情原件版本改变或不可再用，显式选择，原号查回 %s',
    async (mode) => {
      const batch = crypto.randomUUID(),
        item = crypto.randomUUID(),
        material_id = crypto.randomUUID()
      search = new URLSearchParams({ batch })
      const rows = new Map<string, Record<string, unknown>>()
      rows.set(item, {
        batch,
        item,
        path: '更正后.pdf',
        size: 4,
        received: 4,
        missing: [],
        sha256: '2'.repeat(64),
        base: { material_id, version_no: 1 },
        state: 'ready',
        part_size: 1000,
        returns: [],
        receipt: null,
        expires_at: '2099-01-01T12:00:00Z',
      })
      const { sent, checked, failures } = transferFixture(mode, rows)
      const t = messages.library.upload
      const another = await screen.findByRole('radio', { name: t.anotherMaterial })
      expect(another).not.toBeChecked()
      const save = screen.getByRole('button', { name: '上传' })
      expect(save).toBeDisabled()
      expect(sent).toHaveLength(0)
      if (mode === 'unavailable') {
        expect(screen.getByText(t.baseUnavailable)).toBeVisible()
        expect(screen.queryByText(/旧名称/)).toBeNull()
        fireEvent.click(another)
        expect(save).toBeEnabled()
        fireEvent.click(save)
        await waitFor(() => expect(sent).toHaveLength(1))
        expect(sent[0].action).toBe('new')
        expect(sent[0]).not.toHaveProperty('material_id')
        return
      }
      expect(screen.getByText(/从第 1 版发起，当前可比对的是第 2 版/)).toBeVisible()
      expect(screen.getByText(/名称与内容均不同/)).toBeVisible()
      const append = screen.getByRole('radio', { name: /旧名称.pdf.*第 4 版/ })
      expect(append).not.toBeChecked()
      fireEvent.click(append)
      fireEvent.click(screen.getByLabelText(/免费提取正文/))
      fireEvent.click(save)
      expect(await screen.findByText(t.unverified)).toBeVisible()
      expect(sent).toHaveLength(1)
      expect(sent[0]).toEqual({
        action: 'append',
        material_id,
        expected_version: 2,
        process: true,
        review: 'a'.repeat(64),
        page: 0,
        folder: null,
        folder_path: [],
      })
      expect(screen.queryByRole('button', { name: '上传' })).toBeNull()
      expect(push).not.toHaveBeenCalled()
      fireEvent.click(screen.getByRole('button', { name: t.check }))
      const saved = /查看已保存的第 4 版/
      const link = await screen.findByRole('link', { name: saved })
      expect(link.getAttribute('href')).toContain(material_id)
      failures.push(503, 403)
      const recover = screen.getByRole('button', { name: t.recover })
      fireEvent.click(recover)
      await screen.findByRole('alert')
      expect(link).toBeVisible()
      fireEvent.click(recover)
      await waitFor(() => expect(screen.queryByRole('link', { name: saved })).toBeNull())
      expect(screen.queryByText(/更正后.pdf/)).toBeNull()
      expect(sent).toHaveLength(1)
      expect(checked).toEqual([])
    },
  )

  it('保存回执断开后查回原项，不重新传输或确认', async () => {
    const { input, sent, checked } = transferFixture('lost')
    fireEvent.change(input, { target: { files: [new File(['file'], 'a.pdf')] } })
    fireEvent.click(await screen.findByRole('button', { name: '上传' }))
    expect(await screen.findByText(messages.library.upload.unverified)).toBeVisible()
    expect(screen.queryByRole('button', { name: '上传' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: messages.library.upload.check }))
    expect(await screen.findByRole('link', { name: /查看已保存/ })).toBeVisible()
    expect(checked).toEqual(['a.pdf'])
    expect(sent).toHaveLength(1)
  })

  it('recognises first, needs the attestation for a higher license, then uploads', async () => {
    const { input, sent, checked, key } = transferFixture()
    const file = new File(['%PDF-1.4'], '茅台.pdf', { type: 'application/pdf' })
    await waitFor(() => expect(input).toBeInTheDocument())
    fireEvent.change(input, { target: { files: [file] } })
    expect(await screen.findByDisplayValue('中信证券')).toBeInTheDocument()
    expect(screen.getAllByText('待确认').length).toBeGreaterThanOrEqual(3)

    fireEvent.click(screen.getByLabelText('可以出售'))
    const submit = screen.getByRole('button', { name: '上传' })
    expect(submit).toBeDisabled()
    fireEvent.click(screen.getByLabelText('我有权让这份资料「可以出售」。'))
    fireEvent.click(screen.getByLabelText(/描述无误，我确认/))
    fireEvent.click(submit)
    await waitFor(() => expect(sent).toHaveLength(1))
    expect(checked).toEqual(['茅台.pdf'])
    expect(sent[0]).toMatchObject({
      license: 'sale',
      attest: true,
      description: { confirm: true, attributes: { institution: '中信证券' } },
    })
    await waitFor(() =>
      expect(push).toHaveBeenCalledWith(
        '/library?category=uploaded&material=' + key + '&version_no=1',
      ),
    )
  })

  it('换文件后恢复自用许可并清空作者确认，报表年份可逐字输入', async () => {
    const { input } = transferFixture()
    fireEvent.change(input, { target: { files: [new File(['A'], 'a.pdf')] } })
    await screen.findByDisplayValue('中信证券')
    fireEvent.click(screen.getByLabelText('可以出售'))
    fireEvent.click(screen.getByLabelText('我有权让这份资料「可以出售」。'))
    fireEvent.click(screen.getByLabelText(/描述无误，我确认/))
    fireEvent.change(input, { target: { files: [new File(['B'], 'b.pdf')] } })
    await screen.findByDisplayValue('中信证券')
    expect(screen.getByLabelText('可以出售')).not.toBeChecked()
    expect(screen.getByLabelText(/描述无误，我确认/)).not.toBeChecked()
    fireEvent.change(screen.getByDisplayValue('公司研究'), { target: { value: 'annual_report' } })
    const submit = screen.getByRole('button', { name: '上传' })
    expect(submit).toBeDisabled()
    expect(screen.getByText(/发布机构.*中信证券/)).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: '移除发布机构' }))
    const year = screen.getByPlaceholderText('2025')
    for (const value of ['2', '20', '202', '2025']) {
      fireEvent.change(year, { target: { value } })
      expect(year).toHaveValue(value)
    }
    const period = /2025-01-01.*2025-12-31/
    expect(within(screen.getByRole('list')).getByText(period)).toBeVisible()
    expect(within(screen.getByRole('group', { name: 'b.pdf' })).getByText(period)).toBeVisible()
    await waitFor(() => expect(submit).toBeEnabled())
    fireEvent.change(screen.getByDisplayValue('年报'), { target: { value: 'research_company' } })
    const inputNames = screen.getByPlaceholderText('多位用顿号或逗号隔开')
    fireEvent.change(inputNames, {
      target: { value: Array.from({ length: 21 }, (_, i) => '研究员' + i).join('、') },
    })
    expect(screen.getByText(/最多.*20/)).toBeVisible()
    expect(submit).toBeDisabled()
    fireEvent.change(inputNames, { target: { value: '林冬' } })
    expect(submit).toBeEnabled()
  })

  it.each(['received', 'lost', 'wrong-base'])(
    '详情分片送比对，换版保留文件，按原批次核对 %s',
    async (mode) => {
      vi.stubGlobal('crypto', webcrypto)
      const id = crypto.randomUUID()
      const item = entry(id, 'uploaded', '示例.pdf')
      const folder = mode === 'wrong-base' ? 'unfiled' : crypto.randomUUID()
      search = new URLSearchParams({ material: id, version_no: '1', folder })
      const writes: string[] = []
      const pins: Record<string, unknown>[] = []
      let staged: Record<string, unknown>
      let batch = ''
      vi.stubGlobal(
        'fetch',
        routes((url, init) => {
          if (url.includes('/library/materials?')) return json(shelf([item]))
          if (url.endsWith('/materials/' + id + '?version_no=1')) return json(item)
          if (url.endsWith('/versions'))
            return json([item.version, { ...item.version, version_no: 2 }])
          if (init?.method !== 'POST' && init?.method !== 'PUT') return
          writes.push(init.method)
          if (!url.includes('/uploads/')) return json({}, 422)
          const [key, row, action] = url.split('/uploads/')[1].split('/')
          if (!action) {
            batch = key
            const manifest = JSON.parse(String(init.body))
            pins.push(manifest)
            staged = {
              ...manifest,
              batch,
              item: row,
              missing: [0],
              received: 0,
              returns: [],
              state: 'transferring',
              part_size: 1000,
              receipt: null,
              expires_at: '2099-01-01T12:00:00Z',
            }
            return json(
              mode === 'wrong-base'
                ? { ...staged, base: { material_id: id, version_no: 1 } }
                : staged,
            )
          }
          if (action === 'parts') {
            expect(key).toBe(batch)
            expect((init.body as Blob).size).toBe(3)
            if (mode === 'lost') throw new TypeError('offline')
            return json({ ...staged, missing: [], received: 3, state: 'ready' })
          }
          return json({}, 405)
        }),
      )
      page(<LibraryWorkspace csrfToken={'c'.repeat(32)} />)
      const panel = within(await screen.findByRole('article', { name: item.material.name }))
      const choose = await panel.findByLabelText('上传新版本')
      fireEvent.change(choose, { target: { files: [new File(['new'], '新版.pdf')] } })
      const submit = panel.getByRole('button', { name: '上传并比对' })
      const accept = await panel.findByRole('button', { name: '已核对，改为在第 2 版后追加' })
      expect(submit).toBeDisabled()
      expect(writes).toEqual([])
      fireEvent.click(accept)
      expect(panel.getByText('新版.pdf · 与第 2 版比对')).toBeVisible()
      expect(writes).toEqual([])
      fireEvent.click(submit)
      await waitFor(() => expect(pins).toHaveLength(1))
      expect(pins[0]).toEqual({
        path: '新版.pdf',
        size: 3,
        sha256: expect.stringMatching(/^[0-9a-f]{64}$/),
        base: { material_id: id, version_no: 2 },
      })
      const address = '/upload?batch=' + batch + (folder === 'unfiled' ? '' : '&folder=' + folder)
      if (mode === 'received') await waitFor(() => expect(push).toHaveBeenCalledWith(address))
      else {
        const link = await panel.findByRole('link', { name: /查回原批次/ })
        expect(link).toHaveAttribute('href', address)
        expect(link).toHaveTextContent(batch)
        expect(push).not.toHaveBeenCalled()
      }
      expect(submit).toBeDisabled()
      expect(choose).toBeDisabled()
      fireEvent.click(submit)
      expect(writes).toEqual(mode === 'wrong-base' ? ['POST'] : ['POST', 'PUT'])
    },
  )
  it('过期或换账号时不展示清单、文件选择和返回地址', async () => {
    search = new URLSearchParams({ from: 'knowbench', ref: direct })
    const fetcher = routes((url) =>
      url === sourceUrl ? json({ code: 'upload_link_not_found' }, 404) : undefined,
    )
    vi.stubGlobal('fetch', fetcher)
    const { container } = page(<UploadPanel csrfToken="csrf" />)
    expect(await screen.findByRole('alert')).toHaveTextContent('此链接已失效')
    expect(container.querySelector('input[type=file]')).toBeNull()
    expect(screen.queryByText('返回原步骤')).toBeNull()
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(leave).not.toHaveBeenCalled()
  })
  it.each([401, 403, 404])('原引用重试恢复后，返回前核对收到 %i 不再展示预填', async (denied) => {
    search = new URLSearchParams({ from: 'knowbench', ref: direct })
    const answers = [503, 200, denied]
    const fetcher = routes((url) => {
      if (url === sourceUrl) {
        const status = answers.shift()
        return status === 200 ? json(source) : json({ code: 'upload_link_unavailable' }, status)
      }
      if (url.endsWith('/uploads')) return json([])
    })
    vi.stubGlobal('fetch', fetcher)
    page(<UploadPanel csrfToken="csrf" />)
    fireEvent.click(await screen.findByRole('button', { name: '重新核对' }))
    fireEvent.click(await screen.findByRole('button', { name: '返回原步骤' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('此链接已失效')
    expect(screen.queryByText(/600519.SH/)).toBeNull()
    expect(screen.queryByText('返回原步骤')).toBeNull()
    expect(fetcher.mock.calls.filter(([url]) => url === sourceUrl)).toHaveLength(3)
    expect(
      fetcher.mock.calls.every(([, options]) => !options?.method || options.method === 'GET'),
    ).toBe(true)
    expect(leave).not.toHaveBeenCalled()
  })
  it('取消回原步骤不绑定不保存', async () => {
    search = new URLSearchParams({ from: 'knowbench', ref: direct })
    const { sent } = transferFixture()
    fireEvent.click(await screen.findByRole('button', { name: '返回原步骤' }))
    await waitFor(() => expect(leave).toHaveBeenCalledWith(source.return_url))
    expect(sent).toEqual([])
  })
  it('追加版本不带来源和引用申请展示', async () => {
    search = new URLSearchParams({ from: 'knowbench', ref: direct })
    const { container, sent, key } = transferFixture('append')
    await screen.findByText('从 knowbench 来到这里上传资料')
    const input = container.querySelector('input[type=file]') as HTMLInputElement
    fireEvent.change(input, { target: { files: [new File(['updated'], '我的年报.pdf')] } })
    fireEvent.click(await screen.findByRole('radio', { name: /我的年报.pdf/ }))
    fireEvent.click(screen.getByRole('button', { name: '上传' }))
    await waitFor(() => expect(sent).toHaveLength(1))
    expect(sent[0]).toMatchObject({ action: 'append', material_id: key, expected_version: 1 })
    for (const key of ['from', 'ref', 'description']) expect(sent[0]).not.toHaveProperty(key)
  })
  it('a direct upload keeps the return link separate from the upload', async () => {
    search = new URLSearchParams({
      from: 'knowbench',
      ref: direct,
      doc_type: 'law',
      subject: 'other',
    })
    const { container, sent } = transferFixture()
    expect(await screen.findByText('从 knowbench 来到这里上传资料')).toBeInTheDocument()
    expect(screen.getByText(/链接不会改变展示范围/)).toBeInTheDocument()
    expect(await screen.findByText('600519.SH · 年报')).toBeInTheDocument()
    const input = container.querySelector('input[type=file]') as HTMLInputElement
    fireEvent.change(input, { target: { files: [new File(['%PDF'], '年报.pdf')] } })
    // 预填类型与首页识别的机构冲突，先保留两者，移除不适用项后才交件。
    const remove = await screen.findByRole('button', { name: '移除发布机构' })
    expect(screen.getByDisplayValue('年报')).toBeInTheDocument()
    const submit = screen.getByRole('button', { name: '上传' })
    expect(submit).toBeDisabled()
    expect(sent).toHaveLength(0)
    fireEvent.click(remove)
    await waitFor(() => expect(submit).toBeEnabled())
    fireEvent.click(submit)
    await waitFor(() => expect(sent).toHaveLength(1))
    expect(sent[0]).toMatchObject({ description: { doc_type: 'annual_report' } })
    for (const key of ['from', 'ref']) expect(sent[0]).not.toHaveProperty(key)
    await waitFor(() => expect(leave).toHaveBeenCalledWith(source.return_url))
  })
})

describe('供给提醒', () => {
  const actor_id = crypto.randomUUID()
  const event = crypto.randomUUID()
  const now = '2026-12-17T14:40:00Z'
  const material_id = crypto.randomUUID()
  const line = {
    item: crypto.randomUUID(),
    status: 'ready',
    issue: null,
    requested: ['original', 'pages'],
    materials: [
      {
        material_id,
        version_no: 3,
        readings: {
          pages: {
            state: 'ready',
            rule: 'page-rule-1',
            rendition_no: 2,
            reason: null,
            missing: [],
          },
        },
      },
    ],
  }
  const result = {
    source: 'subscription',
    subject: crypto.randomUUID(),
    window: crypto.randomUUID(),
    event,
    version: 4,
    edition: 2,
    subscription: 'active',
    checked: now,
    finished: now,
    found: 2,
    limited: 1,
    demand: crypto.randomUUID(),
    status: 'ready',
    lines: [line],
    state: 'queued',
  }
  it('从原事项返回时，失效的交付项不能被同单其他项替代', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({ actor_id, result })))
    page(<SupplyResult owner={actor_id} event={event} selected={crypto.randomUUID()} />)
    expect(await screen.findByText(messages.supply.missingLine)).toBeVisible()
    expect(screen.queryByText(/page-rule-1/)).toBeNull()
  })
  it('逐项保留已交回的版和缺项，查回断线不重交，撤权后收起', async () => {
    const partial = {
      ...result,
      status: 'partial',
      lines: [
        {
          ...line,
          status: 'partial',
          requested: ['pages', 'table'],
          materials: [
            {
              ...line.materials[0],
              readings: {
                ...line.materials[0].readings,
                table: {
                  state: 'review',
                  rule: 'trial-rule-4',
                  rendition_no: 1,
                  reason: 'fields',
                  missing: ['IS.REVENUE'],
                },
              },
            },
          ],
        },
      ],
    }
    const network = vi
      .fn()
      .mockResolvedValueOnce(json({ actor_id, result: partial }))
      .mockResolvedValueOnce(json({}, 503))
      .mockResolvedValueOnce(json({}, 403))
    vi.stubGlobal('fetch', network)
    const open = vi.fn()
    page(
      <HallLauncher.Provider value={{ current: open }}>
        <SupplyResult owner={actor_id} event={event} selected={line.item} />
      </HallLauncher.Provider>,
    )
    await screen.findByText(/IS.REVENUE/)
    fireEvent.click(screen.getByRole('button', { name: messages.helpAtSource.line }))
    expect(open).toHaveBeenCalledWith({
      page: 'supply/' + event,
      selectors: { line: line.item },
    })
    expect(screen.getByText(messages.supply.allLines)).toHaveAttribute('href', '/supply/' + event)
    expect(screen.getByText(/page-rule-1/)).toBeVisible()
    const link = screen.getByRole('link', { name: '查看资料第 3 版' })
    expect(link).toHaveAttribute('href', '/library?material=' + material_id + '&version_no=3')
    fireEvent.click(screen.getByText(messages.supply.refresh))
    await screen.findByText(messages.supply.unverified)
    expect(screen.getByText(result.demand)).toBeVisible()
    expect(screen.queryByText(messages.helpAtSource.line)).toBeNull()
    expect(screen.getByText(/IS.REVENUE/)).toBeVisible()
    expect(screen.queryByRole('link', { name: '查看资料第 3 版' })).toBeNull()
    fireEvent.click(screen.getByText(messages.supply.refresh))
    await screen.findByText(messages.supply.gone)
    expect(screen.queryByText(/IS.REVENUE/)).toBeNull()
    expect(screen.queryByText(result.demand)).toBeNull()
    expect(network.mock.calls.map(([path, request]) => [path, request.method])).toEqual(
      Array(3).fill(['/api/web/v1/library/supply-results/' + event, 'GET']),
    )
  })
  it('提醒待核可看原单，换号后收起旧内容', async () => {
    let actor = actor_id
    const network = vi.fn(async () => json({ actor_id: actor, result }))
    vi.stubGlobal('fetch', network)
    page(<SupplyResult owner={actor_id} event={event} />)
    await screen.findByText(result.demand)
    expect(screen.getByText(messages.supply.queued)).toBeVisible()
    expect(screen.getByText(messages.supply.ready)).toBeVisible()
    expect(screen.getByText(messages.supply.open)).toHaveAttribute(
      'href',
      '/subscriptions?subscription=' + result.subject + '&revision=2',
    )
    actor = crypto.randomUUID()
    fireEvent.click(screen.getByText(messages.supply.refresh))
    await screen.findByText(messages.supply.unverified)
    expect(screen.queryByText(result.demand)).toBeNull()
    expect(network).toHaveBeenCalledTimes(2)
    expect(network).toHaveBeenCalledWith(
      '/api/web/v1/library/supply-results/' + event,
      expect.objectContaining({ method: 'GET' }),
    )
  })
  it('缺少轮次或事件不符均不显示，未核旧版不跳到最新订阅', async () => {
    for (const patch of [
      { window: null },
      { event: crypto.randomUUID() },
      { edition: null, state: 'history' },
    ]) {
      vi.stubGlobal('fetch', async () => json({ actor_id, result: { ...result, ...patch } }))
      const view = page(<SupplyResult owner={actor_id} event={event} />)
      await screen.findByText(patch.state ? messages.supply.noEdition : messages.supply.unverified)
      expect(screen.queryByText(messages.supply.open)).toBeNull()
      view.unmount()
    }
  })
  it('含额外指令的链接不发起查询', async () => {
    const network = vi.fn()
    vi.stubGlobal('fetch', network)
    page(<SupplyResult owner={actor_id} />)
    await screen.findByText(messages.supply.gone)
    expect(network).not.toHaveBeenCalled()
  })
})

it('公开失效只列本人独立版本，取消失联查回后刷新不可覆盖回执', async () => {
  const item = {
    material_id: crypto.randomUUID(),
    name: 'food.csv',
    revision: 1,
    version_no: 2,
    public: false,
    sources: [{ holding_id: crypto.randomUUID(), basis: 'reference', version_no: 3 }],
  }
  const t = messages.library.favorites
  let writes = 0
  let id = ''
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string, init?: RequestInit) => {
      if (path.endsWith('/remove')) {
        writes++
        id = JSON.parse(String(init?.body)).operation
        throw new Error('offline')
      }
      if (id && path.endsWith('/' + id))
        return json({
          operation: id,
          material_id: item.material_id,
          version_no: 2,
          revision: 2,
          saved: false,
        })
      return id ? json({}, 503) : json({ items: [item], more: false })
    }),
  )
  page(<FavoritePanel csrfToken={'c'.repeat(32)} initial={null} />)
  fireEvent.click(screen.getByRole('button', { name: t.title }))
  expect(await screen.findByText(item.name)).toBeDefined()
  expect(screen.queryByText(t.download)).toBeNull()
  expect(screen.getByRole('link').getAttribute('href')).toContain('version_no=3')
  fireEvent.click(screen.getByRole('button', { name: t.remove }))
  fireEvent.click(await screen.findByRole('button', { name: t.check }))
  expect(await screen.findByText(t.failed)).toBeDefined()
  expect(screen.getByRole('status').textContent).toContain(id)
  expect(screen.queryByText(item.name)).toBeNull()
  expect(writes).toBe(1)
})

describe('空库和无结果', () => {
  it.each(['tool', 'expert'] as const)('没有 %s 时只带方法类型去工坊和市场', async (kind) => {
    search = new URLSearchParams({ method_kind: kind })
    const req = routes((url) => {
      if (url.includes('/library/methods?'))
        return json({ items: [], next_cursor: null, total: 0, classification_pending: 0 })
      if (url.endsWith('/cross-app/links'))
        return json({
          app: 'knowbase',
          targets: {
            knowmart: { web_base_url: 'https://market.example' },
            knowlab: { web_base_url: 'https://lab.example' },
          },
        })
    })
    vi.stubGlobal('fetch', req)
    page(<LibraryWorkspace csrfToken="csrf" />)
    expect(await screen.findByRole('link', { name: '去孵化' })).toHaveAttribute(
      'href',
      'https://lab.example/zh-CN/studio?method_kind=' + kind + '&from=knowbase',
    )
    expect(screen.getByRole('link', { name: '到市场找' })).toHaveAttribute(
      'href',
      'https://market.example/zh-CN/knowbots?kind=' + kind + '&from=knowbase',
    )
    const source = screen.getByLabelText('取得来源')
    fireEvent.change(source, { target: { value: 'market' } })
    fireEvent.click(await screen.findByRole('button', { name: '清除查找条件' }))
    expect(source).toHaveValue('')
    expect(req.mock.calls.every(([, init]) => !init?.method || init.method === 'GET')).toBe(true)
  })
  it('缺市场地址保留上传，筛选空结果可以直接清除', async () => {
    vi.stubGlobal(
      'fetch',
      routes((url) => {
        if (url.includes('/library/materials?')) return json(shelf([]))
        if (url.endsWith('/cross-app/links')) return json({ app: 'knowbase', targets: {} })
      }),
    )
    page(<LibraryWorkspace csrfToken="csrf" />)
    expect(await screen.findByText('暂时无法打开知识市场。')).toBeVisible()
    expect(screen.getByRole('link', { name: '上传' })).toHaveAttribute('href', '/upload')
    fireEvent.change(screen.getByLabelText('主体'), { target: { value: 'x' } })
    const clear = await screen.findByRole('button', { name: '清除查找条件' })
    expect(screen.queryByText(messages.library.shelf.empty)).toBeNull()
    fireEvent.click(clear)
    expect(screen.getByLabelText('主体')).toHaveValue('')
    expect(await screen.findByText(messages.library.shelf.empty)).toBeVisible()
  })
})

describe('ProcessingPanel', () => {
  const offer = {
    kind: 'table',
    rule: 'periodic-statements-4',
    status: 'available',
    operation: null,
    quote: 'a'.repeat(64),
    fee_minor: 0,
    can_withdraw: false,
    updated_at: null,
    reason: null,
    rendition_no: null,
  }
  const panel = <ProcessingPanel id="item" version={2} csrfToken="test" />
  it('正文受限时只保留仍可办的表格读法', async () => {
    const calls = vi.fn(async () =>
      json([
        {
          ...offer,
          kind: 'text',
          rule: 'pdf-text-1',
          status: 'restricted',
          quote: null,
          fee_minor: null,
        },
        offer,
      ]),
    )
    vi.stubGlobal('fetch', calls)
    page(panel)
    expect(await screen.findByText(/正文 · 按处置决定暂停使用/)).toBeVisible()
    expect(screen.getByRole('button', { name: '确认免费提取表格' })).toBeEnabled()
    expect(screen.queryByRole('button', { name: /正文/ })).toBeNull()
    expect(calls).toHaveBeenCalledTimes(1)
  })
  it('确认丢回包后按号查，刷新失败保留回执，重开可撤回', async () => {
    let op = ''
    let writes = 0
    let status = 'available'
    let fail = true
    const row = () => ({
      ...offer,
      operation: op,
      quote: null,
      fee_minor: null,
      can_withdraw: status === 'queued',
      status,
    })
    vi.stubGlobal(
      'fetch',
      vi.fn(async (path: string, opts: RequestInit) => {
        if (opts.method === 'POST') {
          const data = JSON.parse(String(opts.body))
          expect(data.kind).toBe('table')
          expect(data.quote).toBe(offer.quote)
          writes++
          op = data.operation
          status = 'queued'
          throw new TypeError('lost')
        }
        if (opts.method === 'DELETE') {
          expect(path).toMatch(op)
          status = 'withdrawn'
          return json(row())
        }
        if (!op) return json([offer])
        if (path.endsWith('?operation=' + op)) return json([row()])
        if (fail) return json({}, 503)
        return json([row()])
      }),
    )
    const mounted = page(panel)
    fireEvent.click(await screen.findByText('确认免费提取表格'))
    await screen.findByRole('alert')
    expect(screen.getByRole('status')).toHaveTextContent(op)
    expect(screen.getByRole('status')).toHaveTextContent('已排队')
    mounted.unmount()
    fail = false
    page(panel)
    fireEvent.click(await screen.findByText('撤回表格加工'))
    await screen.findByText(/表格 · 已撤回/)
    expect(writes).toBe(1)
  })
  it('采集来件只能撤回原项，丢回包按原号查，刷新失败仍见已撤回', async () => {
    const doc = entry('copy', 'collected', '按需采集.pdf')
    doc.material.content_origin = 'collected'
    search = new URLSearchParams('material=copy&version_no=1')
    const operation = crypto.randomUUID()
    const item = {
      ...offer,
      operation,
      quote: null,
      fee_minor: null,
      status: 'unconfirmed',
      can_withdraw: true,
    }
    const writes: string[] = []
    vi.stubGlobal(
      'fetch',
      routes((url, init) => {
        if (url.includes('/library/materials?')) return json(shelf([doc]))
        if (url.endsWith('/materials/copy?version_no=1')) return json(doc)
        if (url.endsWith('/versions')) return json([doc.version])
        if (url.endsWith('/renditions'))
          return json([
            {
              kind: 'text',
              current: true,
              rendition_no: 2,
              processor: 'knowfeed',
              processor_version: '1',
              indexes: { web: 'ready', evidence: 'unconfirmed' },
              status: 'ready',
              detail: {},
              sha256: doc.version.sha256,
              created_at: doc.version.created_at,
              ready_at: doc.version.created_at,
            },
          ])
        if (!url.includes('/processing')) return
        if (init?.method === 'DELETE') {
          writes.push(url)
          throw new TypeError('lost')
        }
        if (url.endsWith('?operation=' + operation))
          return json([{ ...item, status: 'withdrawn', can_withdraw: false }])
        if (writes.length) return json({}, 503)
        return json([item])
      }),
    )
    page(<LibraryWorkspace csrfToken={'c'.repeat(32)} />)
    fireEvent.click(await screen.findByRole('button', { name: '看读法' }))
    expect(await screen.findByText('网页全文索引 · 正文 v2 · 就绪')).toBeVisible()
    expect(screen.getByText('取证索引 · 正文 v2 · 结果待核')).toBeVisible()
    fireEvent.click(await screen.findByText('撤回表格加工'))
    await screen.findByText(new RegExp(operation + ' · 已撤回'))
    await waitFor(() => expect(screen.queryByText('撤回表格加工')).toBeNull())
    expect(screen.getByText(new RegExp(operation))).toBeVisible()
    expect(screen.queryByText('确认免费提取表格')).toBeNull()
    expect(writes).toEqual([expect.stringContaining('/copy/versions/1/processing/' + operation)])
  })
  it('回执异号不作成功，也不重复发起，手动只查原号', async () => {
    let op = ''
    let calls = 0
    let found = false
    vi.stubGlobal(
      'fetch',
      vi.fn(async (path: string, opts: RequestInit) => {
        if (opts.method === 'POST') {
          calls++
          op = JSON.parse(String(opts.body)).operation
          return json({ ...offer, operation: crypto.randomUUID(), status: 'queued' })
        }
        if (!op) return json([offer])
        if (path.includes('?operation=')) {
          if (!found) throw new TypeError('offline')
          expect(path).toMatch(op)
        }
        return json([{ ...offer, status: 'ready', operation: op, quote: null, fee_minor: null }])
      }),
    )
    page(panel)
    fireEvent.click(await screen.findByText('确认免费提取表格'))
    const read = await screen.findByText('按原号查回')
    expect(screen.getByRole('status')).toHaveTextContent(op)
    found = true
    fireEvent.click(read)
    await screen.findByText(/表格 · 已就绪/)
    expect(calls).toBe(1)
  })
})

describe('查询本人核验依据', () => {
  const reference = '30e7a189-620c-401a-811f-e8e3e5fb85df.4.1'
  const listed = {
    reference,
    name: '专业材料',
    app: 'knowbench',
    status: 'unverified',
    reason: 'coverage_missing',
    created_at: '2026-12-30T06:00:00+08:00',
  }
  const found = {
    state: 'unverified',
    mode: 'latest',
    reason: 'coverage_missing',
    rule: 3,
    revision: 'B',
    publication: 'P',
    lag_seconds: 0,
    at: '2026-12-30T10:00:00+08:00',
    through: '2026-12-30T09:30:00+08:00',
    expires: '2026-12-30T09:30:00+08:00',
    cycle: null,
    observations: [
      {
        source: '原始来源乙',
        record: 'R2',
        revision: 1,
        proof: 'history',
        changes: ['correction'],
        checked: '2026-12-30T10:00:00+08:00',
        since: null,
        through: '2026-12-30T09:30:00+08:00',
        disclosed: null,
        discovered: null,
        obtained: null,
        effective: null,
        withdrawn: null,
        expires: null,
        initial: false,
        gap: '缺少末段',
      },
    ],
  }
  const material_id = '8d308001-5f2f-4494-8bd6-56a1b6168573'
  const row = {
    ...listed,
    task_ref: null,
    need_key: 'first',
    reading: 'pages',
    subject: 'org:trial',
    start: '2025-01-01',
    end: '2025-12-31',
    selection: {
      mode: 'latest',
      sources: [],
      at: found.at,
      initial_only: false,
      max_age_seconds: 0,
      cycle: null,
      fixed: null,
    },
    topics: [],
    codes: [],
    industry: null,
    classification_revision: null,
    editions: [
      {
        material_id,
        progress: null,
        in_library: true,
        name: '校对材料',
        version_no: 2,
        sha256: 'b'.repeat(64),
        disclosed_on: null,
        rendition_no: null,
        rendition_sha256: null,
        finding: found,
        prior: null,
      },
    ],
  }
  it.each(['revoked', 'different', 'offline'])('只按原号查回，%s 停止展示旧证据', async (mode) => {
    search = new URLSearchParams({ verification: reference })
    const calls: string[] = []
    vi.stubGlobal(
      'fetch',
      routes((url, init) => {
        if (!url.endsWith('/verifications/' + reference)) return
        calls.push(init?.method ?? 'GET')
        if (calls.length === 1) return json(row)
        return mode === 'different'
          ? json({ ...row, reference: reference + '0' })
          : json({}, mode === 'revoked' ? 404 : 503)
      }),
    )
    page(<LibraryWorkspace csrfToken={'x'.repeat(32)} />)
    await screen.findByText(/校对材料/)
    expect(screen.getByText(/已核至/)).toHaveTextContent('09:30:00+08:00')
    expect(screen.getByText(/本次允许滞后/)).toHaveTextContent('0 秒')
    expect(screen.getByText(/原始来源乙/)).toBeInTheDocument()
    expect(screen.getByText(/缺少末段/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '重新查看核验依据' }))
    await screen.findByRole('alert')
    expect(screen.queryByText(/校对材料/)).toBeNull()
    expect(calls).toEqual(['GET', 'GET'])
  })
  it('缺字段只展示该版加工状态，可回工作台核对原需求', async () => {
    search = new URLSearchParams({ verification: reference })
    vi.stubGlobal(
      'fetch',
      routes((url) => {
        if (url.endsWith('/cross-app/links'))
          return json({
            app: 'knowbase',
            targets: { knowbench: { web_base_url: 'https://work.example' } },
          })
        if (url.endsWith('/verifications/' + reference))
          return json({
            ...row,
            task_ref: 'knowbench:run:' + material_id,
            status: 'awaiting_reading',
            reason: 'reading_missing',
            reading: 'table',
            editions: [
              {
                ...row.editions[0],
                finding: { ...found, state: 'satisfied', reason: 'verified' },
                progress: {
                  state: 'review',
                  reason: 'fields',
                  rule: 'table-r2',
                  missing: ['revenue'],
                },
              },
            ],
          })
      }),
    )
    page(<LibraryWorkspace csrfToken={'x'.repeat(32)} />)
    expect(await screen.findByText(/质检尚未通过.*缺少所需字段.*table-r2.*revenue/)).toBeVisible()
    const target = await screen.findByRole('link', { name: '回原任务核对这项需求' })
    const address = new URL(target.getAttribute('href')!)
    expect(address.origin).toBe('https://work.example')
    expect(address.pathname).toMatch(/dashboard$/)
    expect(Object.fromEntries(address.searchParams)).toEqual({
      from: 'knowbase',
      verification: reference,
    })
  })
  it('拒绝冲突的核验地址，不请求原件或其他版本', async () => {
    search = new URLSearchParams({ verification: reference, material: material_id })
    const calls: string[] = []
    vi.stubGlobal(
      'fetch',
      routes((url) => {
        if (url.includes('/verifications/') || url.includes('/materials/')) calls.push(url)
        return undefined
      }),
    )
    page(<LibraryWorkspace csrfToken={'x'.repeat(32)} />)
    await screen.findByText('核验地址不完整或有冲突，请从原需求或资料版本重新打开。')
    expect(calls).toEqual([])
  })
})

it('从我的知识按本人权限打开图谱，空状态不请求来源', async () => {
  const requests: string[] = []
  vi.stubGlobal(
    'fetch',
    routes((url) => {
      if (url.includes('/library/objects')) {
        requests.push(url)
        return json([])
      }
    }),
  )
  page(
    <MenuOwner.Provider value={crypto.randomUUID()}>
      <LibraryWorkspace csrfToken="csrf" />
    </MenuOwner.Provider>,
  )
  expect(requests).toEqual([])
  fireEvent.click(await screen.findByRole('button', { name: '图谱' }))
  expect(await screen.findByText('暂无可查看的对象。')).toBeVisible()
  expect(requests).toEqual(['/api/web/v1/library/objects'])
})
