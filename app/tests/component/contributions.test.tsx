import { HallLauncher } from '@/components/platform/hall-link'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { NextIntlClientProvider } from 'next-intl'
import { afterEach, expect, it, vi } from 'vitest'

import { Contributions } from '@/features/library'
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

const open = vi.fn()
const material = crypto.randomUUID(),
  application = crypto.randomUUID(),
  actor = crypto.randomUUID()
const at = '2027-01-02T08:00:00Z'
const digest = 'e'.repeat(64),
  preview = 'b'.repeat(64),
  sha256 = 'c'.repeat(64)
const record = { material, application, revision: 1, version: 1, state: 'draft', at }
const view = {
  ...record,
  digest,
  preview,
  sha256,
  disclosure: {
    title: '周报',
    body: '公开一行',
    source: '统计公报',
    signature: null,
    attachment: null,
  },
  permission: 'creator',
  evidence: '仅供审核的说明',
  missing: [],
  advice: [],
  previous: null,
  event: null,
  remaining: null,
}
const base = '/api/web/v1/library/contributions'
const posts: Record<string, unknown>[] = []
const gets: string[] = []
function openPage(
  params: string,
  respond: (path: string, body?: Record<string, unknown>) => Response,
) {
  search = new URLSearchParams(params)
  window.history.replaceState(null, '', '/contributions?' + search)
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    if (init.method === 'POST') {
      expect(new Headers(init.headers).get('X-CSRF-Token')).toBe('csrf')
      const body = JSON.parse(String(init.body))
      posts.push(body)
      return respond(url, body)
    }
    gets.push(url)
    return respond(url)
  })
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<Contributions actor={actor} csrfToken="csrf" />, {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>
        <NextIntlClientProvider locale="zh-CN" messages={messages} timeZone="UTC">
          <HallLauncher.Provider value={{ current: open }}>{children}</HallLauncher.Provider>
        </NextIntlClientProvider>
      </QueryClientProvider>
    ),
  })
}
afterEach(() => {
  posts.length = gets.length = 0
  sessionStorage.clear()
  open.mockClear()
  vi.unstubAllGlobals()
  window.history.replaceState(null, '', '/')
})
const unavailable = (): Response => Response.json({}, { status: 503 })

it('previews only public words and keeps the original receipt while the application is offline', async () => {
  let operation = ''
  const page = openPage('application=' + application, (url, body) => {
    if (body) {
      operation = String(body.operation)
      throw new TypeError('response interrupted')
    }
    if (url === base + '/' + application) return Response.json(view)
    return unavailable()
  })
  const card = await screen.findByRole('article', { name: '读者可见副本' })
  fireEvent.click(screen.getByRole('button', { name: messages.helpAtSource.filing }))
  expect(open).toHaveBeenCalledWith({ page: 'contributions', selectors: { application } })
  expect(card).toHaveTextContent('公开一行')
  expect(card).not.toHaveTextContent(view.evidence)
  fireEvent.click(screen.getByRole('button', { name: '提交本版' }))
  fireEvent.click(screen.getByRole('button', { name: '确认送审本版' }))
  await screen.findByRole('button', { name: '按原号查回' })
  expect(posts).toEqual([{ action: 'submit', revision: 1, application, preview, operation }])
  expect(window.location.search).toBe('?operation=' + operation)
  expect(Object.values(sessionStorage)).toEqual([operation])
  page.unmount()
  openPage('', (url) =>
    url === base + '/receipts/' + operation
      ? Response.json({ ...record, revision: 2, state: 'pending', operation, digest })
      : unavailable(),
  )
  await screen.findByText(/暂时无法核对当前记录/)
  expect(screen.getByText(/办理时为修订 2/)).toHaveTextContent('待审核')
  expect(screen.queryByRole('button', { name: '提交本版' })).toBeNull()
  expect(posts).toHaveLength(1)
  expect(gets).toContain(base + '/receipts/' + operation)
})
it('rejects ambiguous links, including two copies of the same application', () => {
  openPage('application=' + application + '&application=' + application, unavailable)
  expect(screen.getByRole('alert')).toHaveTextContent('请检查')
  expect([...gets, ...posts]).toHaveLength(0)
})
it('shows exactly what stays after cancellation and cannot submit over changed rights', async () => {
  openPage('application=' + application, (_, body) =>
    body
      ? Response.json({ code: 'contribution_changed' }, { status: 409 })
      : Response.json({
          ...view,
          revision: 3,
          state: 'approved',
          event: crypto.randomUUID(),
          disclosure: {
            ...view.disclosure,
            signature: '署名人',
            attachment: { media: 'text/csv', size: 27, sha256 },
          },
          remaining: { sources: 1, body: true, signature: false, attachment: false },
        }),
  )
  fireEvent.click(await screen.findByRole('button', { name: '取消公开' }))
  expect(screen.getByText(/正文 · 仍有独立依据/)).toBeInTheDocument()
  expect(screen.getByText(/署名 · 本项撤回后/)).toBeInTheDocument()
  expect(screen.getByText(/附件 · 本项撤回后/)).toBeInTheDocument()
  expect(posts).toHaveLength(0)
  fireEvent.click(screen.getByRole('button', { name: '确认取消本项公开' }))
  await screen.findByText(/申请或许可已变/)
  expect(posts).toHaveLength(1)
  expect(posts[0]).toMatchObject({ action: 'cancel', application, revision: 3, preview })
  expect(sessionStorage.length).toBe(0)
  expect(screen.queryByRole('button', { name: '取消公开' })).toBeNull()
})
it('switches version by explicit selection, clearing the original file and permission', async () => {
  openPage('application=' + application, (url, body) => {
    if (body) return unavailable()
    if (url.endsWith('/versions'))
      return Response.json(
        [1, 2].map((version_no) => ({
          version_no,
          sha256,
          size_bytes: 42,
          media_type: 'text/csv',
          created_at: at,
        })),
      )
    return Response.json({
      ...view,
      state: 'correction',
      revision: 3,
      disclosure: { ...view.disclosure, attachment: { size: 42, sha256, media: 'text/csv' } },
    })
  })
  fireEvent.click(await screen.findByRole('button', { name: '按意见补正' }))
  await screen.findByRole('option', { name: '第 2 版' })
  fireEvent.change(screen.getByLabelText('资料版本'), { target: { value: '2' } })
  expect(screen.getByRole('checkbox', { name: /附上第 2 版/ })).not.toBeChecked()
  expect(screen.getByLabelText('公开许可')).toHaveValue('unknown')
  fireEvent.click(screen.getByRole('button', { name: '保存草稿并预览' }))
  await waitFor(() => expect(posts).toHaveLength(1))
  expect(posts[0]).toMatchObject({
    action: 'save',
    application,
    revision: 3,
    material,
    version: 2,
    evidence: '',
    permission: 'unknown',
    attachment: false,
  })
})
