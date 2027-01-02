import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { afterEach, expect, it, vi } from 'vitest'
import { OrganizationDesk } from '@/features/library/ui/organization'
import { organizationDecision, previewOrganization } from '@/features/library/api/organization'
import { MenuOwner } from '@/components/platform/owner-boundary'
import messages from '@/messages/zh-CN.json'

vi.mock('@/i18n/navigation', () => ({ Link: 'a' }))

const id = crypto.randomUUID(),
  original = 'a'.repeat(64),
  basis = 'b'.repeat(64)
const current = { name: 'A.txt', material: id, version: 1, original, approved: true }
const terms = { material: id, version: 1, original, first: 1, last: 1 }
const offer = {
  role: 'executor',
  version: '1',
  basis,
  model: 'demo',
  provider: 'test',
  maximum: '1.000000',
  currency: 'CNY',
  estimate: '0.200000',
  connection: 'demo',
  destination: 'https://model.test/v1/responses',
  price_as_of: 'v1',
  payer: 'personal_external',
}
const pin = {
  ...terms,
  head: 1,
  reading: crypto.randomUUID(),
  edition: 1,
  digest: basis,
  excerpt: original,
}
const review = { terms, pin, offer, basis, excerpt: 'Only this line' }
const empty = { automatic: null, orders: [], revision: 0, more: false }
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } })
const iso = '2026-12-31T17:05:00Z'
const t = messages.library.organization

function page(initial: string | null = null) {
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <NextIntlClientProvider locale="zh-CN" messages={messages} timeZone="Asia/Shanghai">
      <QueryClientProvider client={cache}>
        <MenuOwner.Provider value={id}>
          <OrganizationDesk initial={initial} current={current} csrfToken="token" />
        </MenuOwner.Provider>
      </QueryClientProvider>
    </NextIntlClientProvider>,
  )
}
const click = async (name: string) => fireEvent.click(await screen.findByRole('button', { name }))
afterEach(() => {
  vi.unstubAllGlobals()
  history.replaceState(null, '', '/zh-CN/library')
})

it('只查原号，查回后最新状态失败仍保留回执，重开不再派工', async () => {
  let posts = 0,
    checks = 0,
    operation = ''
  const fetcher = vi.fn(async (url: string, options: RequestInit) => {
    if (url.endsWith('/preview')) return json(review)
    if (url.endsWith('/actions')) {
      posts++
      operation = JSON.parse(String(options.body)).operation
      expect(location.href).toContain(operation)
      throw Error('reply lost')
    }
    if (url.includes('/receipts/')) {
      checks++
      expect(url.endsWith(operation)).toBe(true)
      return json({
        operation,
        action: 'manual',
        work: operation,
        position: null,
        revision: 0,
        at: iso,
      })
    }
    if (url.includes('?work=')) return json({}, 503)
    return json(empty)
  })
  vi.stubGlobal('fetch', fetcher)
  const first = page()
  expect(fetcher).not.toHaveBeenCalled()
  await click(t.title)
  await click(t.preview)
  await screen.findByText('Only this line')
  await click(t.confirm)
  await screen.findByText(t.refreshFailed)
  expect(screen.getByText(operation, { exact: false })).toBeInTheDocument()
  expect(screen.queryByText('Only this line')).toBeNull()
  expect([posts, checks]).toEqual([1, 1])
  first.unmount()
  page(operation)
  await screen.findByText(t.refreshFailed)
  await click(t.refresh)
  await waitFor(() => expect([posts, checks]).toEqual([1, 2]))
})

it('不能用别版预览或另一份操作的回执', async () => {
  vi.stubGlobal('fetch', async () => json({ ...review, pin: { ...pin, version: 2 } }))
  await expect(previewOrganization('token', terms)).rejects.toThrow('library_contract_invalid')
  vi.stubGlobal('fetch', async () =>
    json({
      operation: crypto.randomUUID(),
      work: null,
      action: 'disable',
      revision: 1,
      at: iso,
      position: null,
    }),
  )
  await expect(organizationDecision(id)).rejects.toThrow('library_contract_invalid')
})

it('撤权后不显示缓存的片段或候选', async () => {
  const op = crypto.randomUUID(),
    task = crypto.randomUUID()
  const work = {
    id: op,
    task,
    read_id: crypto.randomUUID(),
    setting: null,
    material: id,
    version: 1,
    name: 'A.txt',
    held: '0.500000',
    state: 'ready',
    reason: null,
    created: iso,
    pin,
    price: offer,
    withdrawn: false,
    current: true,
    revision: 0,
    evidence: { 1: 'price A' },
    decisions: [],
    result: {
      ...offer,
      revision: 0,
      request_time: iso,
      operation_id: op,
      task_id: task,
      attempt_id: crypto.randomUUID(),
      billing_reference: null,
      meter: 'measured',
      estimated: '0.500000',
      tokens: { total: 6 },
    },
    candidates: {
      items: [
        { kind: 'topic', line: 1, value: 'market', left: null, right: null },
        { kind: 'entity', line: 1, value: '试验场', left: null, right: null },
        { kind: 'relation', line: 1, value: '归属', left: '甲', right: '乙' },
      ],
      missing: [],
    },
  }
  const checks: string[] = []
  let allowed = true
  vi.stubGlobal('fetch', async (url: string) => {
    if (url.includes('/receipts/'))
      return json({
        operation: op,
        action: 'manual',
        work: op,
        position: null,
        revision: 0,
        at: iso,
      })
    if (url.includes('/objects/personal')) {
      checks.push(url)
      return json({}, 404)
    }
    return allowed ? json({ ...empty, orders: [work] }) : json({}, 403)
  })
  page(op)
  await screen.findByText('market')
  expect(screen.getByText(t.billPending)).toBeInTheDocument()
  expect(screen.getByText(t.noSummary)).toBeInTheDocument()
  expect(checks).toHaveLength(0)
  await click('核对图谱对象')
  await waitFor(() => expect(checks).toHaveLength(1))
  const params = new URL(checks[0], location.origin).searchParams
  expect(Object.fromEntries(params)).toEqual({
    material: id,
    version: '1',
    work: op,
    position: '1',
  })
  await click('核对图谱关系')
  await waitFor(() => expect(checks).toHaveLength(2))
  expect(new URL(checks[1], location.origin).searchParams.get('position')).toBe('2')
  allowed = false
  await click(t.refresh)
  await screen.findByText(t.refreshFailed)
  expect(screen.queryByText('market')).toBeNull()
  expect(screen.queryByText('核对图谱对象')).toBeNull()
  expect(screen.queryByText('核对图谱关系')).toBeNull()
  expect(screen.queryByText(t.noSummary)).toBeNull()
  expect(screen.queryByText('price A', { exact: false })).toBeNull()
  expect(screen.queryByText(t.adopt)).toBeNull()
})
