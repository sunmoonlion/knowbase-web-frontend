import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { afterEach, expect, it, vi } from 'vitest'
import { RecycleSession, Removal } from '@/features/library/ui/recycle'
import messages from '@/messages/zh-CN.json'

vi.mock('@/i18n/navigation', () => ({ Link: 'a' }))
const material = crypto.randomUUID()
const at = '2027-01-02T00:00:00Z'
const name = '研究说明.txt'
const versions = [{ version: 1, size: 120, created: at, effects: ['frozen', 'grant'] }]
const preview = {
  material,
  name,
  preview: 'a'.repeat(64),
  policy_days: null,
  folders: [],
  versions,
}
const removed = (operation: string) => ({
  operation,
  record: operation,
  action: 'remove',
  state: 'recycled',
  revision: 1,
  at,
})
const row = (record: string) => ({
  kind: 'recycle',
  record,
  material,
  name,
  folders: ['备份'],
  started: at,
  due: null,
  state: 'recycled',
  revision: 1,
})
const detail = (record: string) => ({
  ...row(record),
  versions,
  history: [removed(record)],
  recoverable: true,
  review_at: null,
  retention_reason: null,
  steps: [],
  stoppable: false,
  clearance: null,
})
const page = (initial?: string) =>
  render(
    <NextIntlClientProvider locale="zh-CN" messages={messages} timeZone="Asia/Shanghai">
      <QueryClientProvider client={new QueryClient()}>
        <RecycleSession csrfToken={'c'.repeat(32)} initial={initial}>
          <Removal ids={[material]} done={vi.fn()} />
        </RecycleSession>
      </QueryClientProvider>
    </NextIntlClientProvider>,
  )

function reply(value: unknown, status = 200) {
  return Response.json(value, { status })
}
async function click(name: string) {
  const b = await screen.findByRole('button', { name })
  await waitFor(() => expect(b).toBeEnabled())
  fireEvent.click(b)
}

afterEach(() => {
  window.history.replaceState(null, '', '/')
  vi.unstubAllGlobals()
})

it('预览不完整不能删，依赖变化拒绝后重查并清掉本次提交', async () => {
  let failed = true
  let writes = 0
  vi.stubGlobal('fetch', async (url: string, options: RequestInit) => {
    if (url.endsWith('/search')) return reply({ records: [], after: null })
    if (options.method === 'POST') {
      writes++
      return reply({ code: 'dependency_changed' }, 409)
    }
    return failed ? reply({}, 503) : reply(preview)
  })
  page()
  await click('删除本人原稿')
  expect(await screen.findByText(/影响未查全/)).toBeVisible()
  expect(screen.getByRole('button', { name: '确认删除' })).toBeDisabled()
  failed = false
  await click('重新核对')
  expect(await screen.findByText(/冻结交付/)).toBeVisible()
  await click('确认删除')
  expect(await screen.findByText(/本项未受理/)).toBeVisible()
  expect(writes).toBe(1)
  expect(location.search).toBe('')
  expect(screen.queryByText('按原号查回')).toBeNull()
})

it('删除丢包刷新只读原号，现状不可用时保留本人回执，失权后隐藏', async () => {
  const writes: string[] = []
  let status = 503
  const seen: string[] = []
  vi.stubGlobal('fetch', async (url: string, options: RequestInit) => {
    if (url.endsWith('/search')) return reply({ records: [], after: null })
    if (url.endsWith('/removal')) {
      if (options.method !== 'POST') return reply(preview)
      writes.push(JSON.parse(String(options.body)).operation)
      throw new TypeError('closed')
    }
    if (url.includes('/receipts/')) {
      seen.push(url.split('/').pop()!)
      return reply(removed(writes[0]))
    }
    return reply({}, status)
  })
  const view = page()
  await click('删除本人原稿')
  await click('确认删除')
  expect(await screen.findByText(/结果待核/)).toBeVisible()
  const op = new URLSearchParams(location.search).get('recycleOperation')
  expect(op).toBe(writes[0])
  expect(screen.getByRole('button', { name: '删除本人原稿' })).toBeDisabled()
  view.unmount()
  page(op!)
  await click('按原号查回')
  expect(await screen.findByText(/当前处置状态暂时查不到/)).toBeVisible()
  expect(screen.getByText('操作号 ' + op)).toBeVisible()
  status = 403
  await click('重新核对')
  expect(await screen.findByText(/当前账号无法查看/)).toBeVisible()
  expect(screen.queryByText('操作号 ' + op)).toBeNull()
  expect(writes).toEqual([op])
  expect(seen).toEqual([op])
})

it('筛选、按删除记录翻页，恢复只送一次，按原号查到结果后不重办', async () => {
  const record = crypto.randomUUID()
  const cursor = crypto.randomUUID()
  const pages: Record<string, string>[] = []
  const mutations: Record<string, string>[] = []
  let restored = false
  vi.stubGlobal('fetch', async (url: string, options: RequestInit) => {
    if (url.endsWith('/search')) {
      const body = JSON.parse(String(options.body))
      pages.push(body)
      return reply(
        body.after ? { records: [row(record)], after: null } : { records: [], after: cursor },
      )
    }
    if (options.method === 'POST') {
      mutations.push(JSON.parse(String(options.body)))
      return reply({}, 503)
    }
    if (url.endsWith('/receipts/' + mutations[0]?.operation)) {
      restored = true
      return reply({
        operation: mutations[0].operation,
        record,
        revision: 2,
        at,
        state: 'restored',
        action: 'restore',
      })
    }
    return restored ? reply({}, 503) : reply(detail(record))
  })
  page()
  await click('回收站')
  fireEvent.change(screen.getByLabelText('资料名称'), { target: { value: '研究' } })
  await click('查找删除记录')
  await click('下一页')
  await click('查看处置进度')
  expect(pages.at(-1)).toEqual({ name: '研究', after: cursor })
  await click('恢复本人原稿')
  await click('按原号查回')
  expect(await screen.findByText(/当前处置状态暂时查不到/)).toBeVisible()
  expect(screen.getByText('操作号 ' + mutations[0].operation)).toBeVisible()
  expect(screen.queryByRole('button', { name: '恢复本人原稿' })).toBeNull()
  expect(mutations).toEqual([{ operation: expect.any(String), revision: 1, action: 'restore' }])
})

it('逐版确认，清除回包丢失后只查原号，外部回执未到仍显示处理中', async () => {
  const id = crypto.randomUUID(),
    op = crypto.randomUUID(),
    hash = 'b'.repeat(64)
  const commands: Record<string, string>[] = []
  const decision = () => ({
    operation: commands[0]?.operation,
    record: id,
    action: 'clear',
    state: 'clearing',
    revision: 2,
    at,
  })
  let progress = 0
  vi.stubGlobal('fetch', async (url: string, options: RequestInit) => {
    if (url.endsWith('/search')) return reply({ records: [row(id)], after: null })
    if (url.includes('/receipts/')) {
      expect(url.endsWith('/' + commands[0].operation)).toBe(true)
      progress = 1
      return reply(decision())
    }
    if (options.method === 'POST') {
      commands.push(JSON.parse(String(options.body)))
      throw new TypeError('lost')
    }
    if (progress === 1) return reply({}, 503)
    if (progress === 2)
      return reply({
        ...detail(id),
        state: 'clearing',
        revision: 2,
        recoverable: false,
        history: [decision(), removed(id)],
        steps: [
          {
            operation: op,
            version: 1,
            part: 'evidence_index',
            state: 'unknown',
            updated: at,
            keep_until: null,
            reasons: [],
          },
          {
            operation: crypto.randomUUID(),
            version: 1,
            part: 'supply',
            state: 'retained',
            updated: at,
            keep_until: '2030-04-01T00:00:00Z',
            reasons: [],
          },
          {
            operation: crypto.randomUUID(),
            version: 1,
            part: 'web_index',
            state: 'cleared',
            updated: at,
            keep_until: null,
            reasons: [],
          },
        ],
      })
    return reply({
      ...detail(id),
      clearance: {
        preview: hash,
        versions: [{ version: 1, effect: 'release', reasons: ['frozen'] }],
      },
    })
  })
  page()
  await click('回收站')
  await click('查看处置进度')
  await click('彻底删除')
  expect(await screen.findByText(/仅解除本人关系，独立权利继续有效/)).toBeVisible()
  await click('确认提交处置')
  expect(await screen.findByText(/结果待核/)).toBeVisible()
  expect(commands).toEqual([
    { action: 'clear', operation: expect.any(String), revision: 1, preview: hash },
  ])
  await click('按原号查回')
  expect(await screen.findByText(/当前处置状态暂时查不到/)).toBeVisible()
  expect(screen.getByText('操作号 ' + commands[0].operation)).toBeVisible()
  progress = 2
  await click('重新核对')
  expect(await screen.findByText(/取证检索索引 · 结果待核/)).toBeVisible()
  expect(screen.getByText(/网页全文索引 · 已清除/)).toBeVisible()
  expect(screen.getByText(/供给侧副本 · 保留/)).toBeVisible()
  expect(screen.getByText(/供给方按独立留存期保留至/)).toBeVisible()
  expect(screen.queryByRole('button', { name: '恢复本人原稿' })).toBeNull()
  expect(commands).toHaveLength(1)
})

it('按删除记录查进度，撤回只传原修订，版本已开始时要求重查', async () => {
  const id = crypto.randomUUID(),
    commands: Record<string, string>[] = []
  vi.stubGlobal('fetch', async (url: string, options: RequestInit) => {
    if (url.endsWith('/search')) return reply({ records: [], after: null })
    if (options.method === 'POST') {
      commands.push(JSON.parse(String(options.body)))
      return reply({ code: 'disposal_changed' }, 409)
    }
    return reply({
      ...detail(id),
      state: 'clearing',
      revision: 2,
      recoverable: false,
      stoppable: true,
      steps: [
        {
          operation: crypto.randomUUID(),
          version: 1,
          part: 'original',
          state: 'waiting',
          updated: at,
          keep_until: null,
          reasons: [],
        },
      ],
    })
  })
  page()
  await click('回收站')
  fireEvent.change(await screen.findByLabelText('删除记录号'), { target: { value: id } })
  await click('按记录号查进度')
  await click('撤回未开始的清除')
  expect(await screen.findByText(/本项未受理/)).toBeVisible()
  expect(commands).toEqual([{ action: 'stop', revision: 2, operation: expect.any(String) }])
})

it('原号查回被拒时明示当前账号无法查看，保留查回入口且不补发', async () => {
  const op = crypto.randomUUID()
  const history: string[] = []
  vi.stubGlobal('fetch', async (url: string, options: RequestInit) => {
    if (url.endsWith('/search')) return reply({ records: [], after: null })
    history.push((options.method ?? 'GET') + ' ' + url.split('/').pop())
    return reply({}, 404)
  })
  page(op)
  await click('按原号查回')
  expect(await screen.findByText(/当前账号无法查看/)).toBeVisible()
  expect(screen.queryByText('操作号 ' + op)).toBeNull()
  expect(screen.getByRole('button', { name: '删除本人原稿' })).toBeDisabled()
  expect(screen.getByRole('button', { name: '按原号查回' })).toBeEnabled()
  expect(history).toEqual(['GET ' + op])
})

it('特殊处置按执行号查看本人关系和逐版进度，不能恢复或代撤', async () => {
  const id = crypto.randomUUID()
  const calls: string[] = []
  vi.stubGlobal('fetch', async (url: string, options: RequestInit) => {
    if (url.endsWith('/search')) return reply({ records: [], after: null })
    calls.push(options.method!)
    return reply({
      ...detail(id),
      kind: 'special',
      revision: 3,
      history: [],
      recoverable: false,
      state: 'clearing',
      steps: [
        {
          operation: crypto.randomUUID(),
          version: 1,
          part: 'original',
          state: 'waiting',
          updated: at,
          keep_until: null,
          reasons: [],
        },
      ],
    })
  })
  page()
  await click('回收站')
  fireEvent.change(await screen.findByLabelText('删除记录号'), { target: { value: id } })
  await click('按记录号查进度')
  expect(await screen.findByText(/特殊处置生效/)).toBeVisible()
  expect(screen.getByText(/原件 · 未开始/)).toBeVisible()
  expect(screen.queryByText(/保留期限待核/)).toBeNull()
  expect(screen.queryByRole('button', { name: '恢复本人原稿' })).toBeNull()
  expect(screen.queryByRole('button', { name: '撤回未开始的清除' })).toBeNull()
  expect(calls.every((m) => !m || m === 'GET')).toBe(true)
})

it('按原删除记录展示获准公开的保留原因和复查时间，只能恢复本人关系', async () => {
  const id = crypto.randomUUID()
  vi.stubGlobal('fetch', async (url: string) => {
    if (url.endsWith('/search')) return reply({ records: [], after: null })
    return reply({
      ...detail(id),
      state: 'held',
      revision: 4,
      review_at: at,
      retention_reason: 'rights',
    })
  })
  page()
  await click('回收站')
  fireEvent.change(await screen.findByLabelText('删除记录号'), { target: { value: id } })
  await click('按记录号查进度')
  expect(await screen.findByText(/需核对权利依据/)).toBeVisible()
  expect(screen.getByText(/下一次复查/)).toBeVisible()
  expect(screen.getByRole('button', { name: '恢复本人原稿' })).toBeEnabled()
  expect(screen.queryByRole('button', { name: '撤回未开始的清除' })).toBeNull()
})
