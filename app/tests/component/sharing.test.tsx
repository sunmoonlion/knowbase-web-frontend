import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { NextIntlClientProvider } from 'next-intl'
import { afterEach, expect, it, vi } from 'vitest'

import { ConsentsPanel } from '@/features/library'
import messages from '@/messages/zh-CN.json'

let search = new URLSearchParams()
vi.mock('next/navigation', () => ({ useSearchParams: () => search }))
vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))

const material = crypto.randomUUID(),
  authorization = crypto.randomUUID(),
  read_id = crypto.randomUUID()
const source = { material, version: 2, holding: crypto.randomUUID() }
const terms = { readings: ['original'], use: 'read', until: '2040-02-01T22:21:00Z', onward: false }
const now = '2027-01-01T12:00:00Z'
const pin = { revision: 2, sha256: '1'.repeat(64) }
const basis = { title: '指定版本', original_readable: true }
const impact = { affected: 0, delivered: 1, downloads: 0, independent: true }
const detail = {
  ...basis,
  authorization,
  material,
  revision: 3,
  version: 2,
  recipient: null,
  state: 'active',
  direction: 'received',
  notice: null,
  latest: null,
  terms,
  available: ['original'],
  pins: { original: pin },
}
const proof = { authorization, revision: 1, at: now, action: 'share', terms, impact }
const received = 'view=received&kind=sharing&authorization_id=' + authorization
const issued = 'view=issued&kind=sharing&material_id=' + material + '&version_no=2'
const base = '/api/web/v1/library/shares'
const posts: string[] = []
const gets: string[] = []
function openPage(
  params: string,
  respond: (path: string, body?: Record<string, unknown>) => Response,
) {
  search = new URLSearchParams(params)
  window.history.replaceState(null, '', '/consents?' + search)
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    const method = init.method ?? 'GET'
    if (method === 'POST') {
      expect(new Headers(init.headers).get('X-CSRF-Token')).toBe('csrf')
      posts.push(url)
    } else gets.push(url)
    if (url.includes('/authorizations?'))
      return Response.json({ items: [], next_after: null, checked_at: now })
    if (url.endsWith('/platform-withdrawals')) return Response.json([])
    return respond(url, init.body ? JSON.parse(String(init.body)) : undefined)
  })
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<ConsentsPanel csrfToken="csrf" />, {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>
        <NextIntlClientProvider locale="zh-CN" messages={messages} timeZone="UTC">
          {children}
        </NextIntlClientProvider>
      </QueryClientProvider>
    ),
  })
}
afterEach(() => {
  posts.length = gets.length = 0
  vi.unstubAllGlobals()
  window.history.replaceState(null, '', '/')
})
it('pins the edition, previews the exact account and recovers a lost reply by number, even if current scope is offline', async () => {
  let recovered = false
  let saved: unknown,
    operation = ''
  const page = openPage(issued, (url, b) => {
    if (url === base + '/sources/' + material + '/2')
      return Response.json({ ...basis, source, readings: ['original'] })
    if (url === base + '/preview') {
      saved = b
      return Response.json({
        ...basis,
        title: basis.title,
        version: 2,
        terms: b?.terms,
        recipient: b?.recipient,
        previous: null,
        pins: detail.pins,
        impact,
        preview: 'b'.repeat(64),
      })
    }
    if (url === base) {
      operation = String(b?.operation)
      expect(b?.confirmed).toBe(true)
      expect(b?.request).toEqual(saved)
      expect(window.location.search).toContain(operation)
      throw new TypeError()
    }
    if (url === base + '/receipts/' + operation) {
      recovered = true
      return Response.json({ ...proof, operation, terms: (saved as typeof proof).terms })
    }
    return new Response(null, { status: 503 })
  })
  fireEvent.change(await screen.findByLabelText('接收账号'), { target: { value: ' second ' } })
  fireEvent.change(screen.getByLabelText('截止时间（本地时间）'), {
    target: { value: '2039-12-23T01:02' },
  })
  expect(screen.getByLabelText('允许对方继续转授')).not.toBeChecked()
  fireEvent.click(screen.getByRole('button', { name: '预览分享' }))
  const confirm = await screen.findByRole('button', { name: '确认分享' })
  expect(saved).toMatchObject({
    source,
    recipient: 'second',
    action: 'share',
    terms: { readings: ['original'], use: 'read', onward: false },
  })
  expect(confirm).toBeDisabled()
  fireEvent.click(screen.getByRole('checkbox', { name: /我有权/ }))
  fireEvent.click(confirm)
  expect(await screen.findByText(/分享已生效/)).toBeVisible()
  expect(recovered).toBe(true)
  expect(await screen.findByText(/暂时无法核实当前范围/)).toBeVisible()
  page.unmount()
  openPage('view=issued&shareOperation=' + operation, (url) =>
    url === base + '/receipts/' + operation
      ? Response.json({ ...proof, operation })
      : new Response(null, { status: 503 }),
  )
  expect(await screen.findByText(/分享已生效/)).toBeVisible()
  expect(posts).toEqual([base + '/preview', base])
})
it('does not read on arrival, hides a delivered page if the next page is denied and never retries it', async () => {
  const endpoint = base + '/' + authorization
  let withdrawn = false
  openPage(received, (url, b) => {
    if (url === endpoint)
      return Response.json(
        withdrawn
          ? {
              ...detail,
              state: 'ended',
              available: [],
              title: null,
              material: null,
              pins: {},
              terms: null,
            }
          : detail,
      )
    if (b?.offset === 0 && b.kind === 'original' && b.revision === 3)
      return Response.json({
        read_id,
        version_no: 2,
        sha256: pin.sha256,
        rendition: null,
        kind: 'lines',
        offset: 0,
        sheets: ['1'],
        sheet: 0,
        columns: [],
        scanned: 21,
        total: 21,
        rows: Array.from({ length: 20 }, (_, i) => ({ number: i + 1, values: ['指定内容' + i] })),
      })
    withdrawn = true
    return new Response(null, { status: 403 })
  })
  const read = await screen.findByRole('button', { name: '阅读原件' })
  expect(posts).toEqual([])
  expect(screen.queryByRole('button', { name: '下载原件' })).toBeNull()
  fireEvent.click(read)
  expect(await screen.findByText('指定内容0')).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: '后一页' }))
  await waitFor(() => expect(screen.queryByText('指定内容0')).toBeNull())
  await waitFor(() => expect(screen.queryByText(/指定版本/)).toBeNull())
  expect(posts).toEqual([endpoint + '/read', endpoint + '/read'])
})
it('rejects a wrong recipient direction and conflicting lookup numbers before offering a read', async () => {
  const page = openPage(received, () => Response.json({ ...detail, direction: 'issued' }))
  await screen.findByText(/暂时无法核实当前范围/)
  expect(screen.queryByText(/指定版本/)).toBeNull()
  page.unmount()
  const count = gets.length
  openPage(issued + '&shareOperation=' + read_id + '&withdrawal=' + authorization, () =>
    Response.json(detail),
  )
  expect(screen.getByRole('alert')).toBeVisible()
  expect(gets).toHaveLength(count)
  expect(posts).toHaveLength(0)
})

it('removes the previous share completely on switching to usage records and back', async () => {
  const page = openPage(received, (url) =>
    Response.json(url.includes('my-reads') ? { items: [], next_before: null } : detail),
  )
  await screen.findByRole('button', { name: '阅读原件' })
  search = new URLSearchParams('view=reads&material_id=' + material + '&version_no=2')
  page.rerender(<ConsentsPanel csrfToken="csrf" />)
  await waitFor(() => expect(gets.some((u) => u.includes('my-reads'))).toBe(true))
  expect(screen.queryByText(/指定版本/)).toBeNull()
  search = new URLSearchParams(received)
  page.rerender(<ConsentsPanel csrfToken="csrf" />)
  expect(await screen.findByRole('button', { name: '阅读原件' })).toBeVisible()
  expect(posts).toHaveLength(0)
})
