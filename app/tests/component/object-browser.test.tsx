import { renderToString } from 'react-dom/server'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { afterEach, expect, it, vi } from 'vitest'
import { MenuOwner } from '@/components/platform/owner-boundary'
import { GraphPanel } from '@/features/library/ui/object-browser'

const id = () => crypto.randomUUID()
const root = '/api/web/v1/library/objects'
const base = root + '/transport'
const now = '2026-12-31T16:00:00Z'
const owner = id()
const hash = 'b'.repeat(64)
const hit = {
  identity: id(),
  entity: 'carrier',
  label: '联营',
  identifier: 'C-1',
  namespace: 'permit',
  updated: now,
  revision: hash,
  relations: 1,
}
const edition = id(),
  material = id()
const period = {
  since: now,
  until: null,
  ending: 'ongoing',
  precision: 'day',
  zone: 'Asia/Shanghai',
}
const profile = {
  ...hit,
  names: [
    {
      ...period,
      label: hit.label,
      identifier: hit.identifier,
      namespace: hit.namespace,
      recorded: now,
      field: 'issuer',
      reliable: true,
      edition,
      version: 1,
      material,
    },
  ],
}
const link = {
  ...period,
  rule: id(),
  assertion: id(),
  subject: hit.identity,
  subject_name: { label: hit.label, namespace: hit.namespace, identifier: hit.identifier },
  caption: '受托承运',
  predicate: 'carries',
  target: id(),
  target_name: { label: '城际线路', identifier: 'O-22', namespace: 'route' },
  value: null,
  fact: null,
  basis: 1,
  revision: 2,
  updated: now,
}
const source = {
  edition,
  material,
  version: 1,
  field: 'original',
  arrival: id(),
  pin: edition,
  part: 0,
  line: 1,
  digest: hash,
  id: id(),
  channel: 'registry',
  evidence: '运输许可公告',
  recorded: now,
}
const open = (actor: string | null = owner, initial?: string) => (
  <NextIntlClientProvider locale="zh-CN" messages={{}} timeZone="Asia/Shanghai">
    <MenuOwner.Provider value={actor}>
      <GraphPanel csrfToken="test" initial={initial} />
    </MenuOwner.Provider>
  </NextIntlClientProvider>
)
function mount() {
  const client = new QueryClient()
  const wrap = (actor: string | null) => (
    <QueryClientProvider client={client}>{open(actor)}</QueryClientProvider>
  )
  const ui = render(wrap(owner))
  return {
    client,
    lock: () => ui.rerender(wrap(null)),
    resume: () => ui.rerender(wrap(owner)),
    switchAccount: () => ui.rerender(wrap(id())),
  }
}
const click = async (name: string | RegExp) =>
  fireEvent.click(await screen.findByRole('button', { name }))
async function visit() {
  await click('图谱')
  await click(/联营.*C-1/)
  await click('关系图')
  await click(/受托承运/)
  await click('查看原文位置')
}
function serving(lost = false) {
  const log = { writes: 0, reads: 0, op: '', hidden: false }
  const receipt = () => ({
    operation: log.op,
    support: source.id,
    domain: 'transport',
    assertion: link.assertion,
    edition,
    version: 1,
    recorded: now,
  })
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url === root + '/reads/' + log.op && log.op) {
      log.reads++
      return Response.json({ ...receipt(), content: null })
    }
    if (log.hidden || log.reads)
      return Response.json({ code: 'unavailable' }, { status: log.hidden ? 403 : 503 })
    if (url === root)
      return Response.json([
        { domain: 'transport', entities: [{ code: 'carrier', name: '承运商' }] },
      ])
    if (url === base + '/records') return Response.json({ items: [hit], next_cursor: null })
    if (url === base + '/records/' + hit.identity) return Response.json(profile)
    if (url === base + '/assertions/' + link.assertion)
      return Response.json({ ...link, standard: null, digest: hash, evidence: [source] })
    if (url.startsWith(base + '/assertions?'))
      return Response.json({ items: [link], next_cursor: null })
    if (url === base + '/assertions/' + link.assertion + '/read') {
      const body = JSON.parse(String(init.body))
      log.op = body.operation
      log.writes++
      expect(body).toEqual({ operation: log.op, digest: hash, support: source.id, at: null })
      if (lost) throw new Error('offline')
      return Response.json({ ...receipt(), content: '首行运输许可' })
    }
    return Response.json({}, { status: 404 })
  })
  return log
}

afterEach(() => {
  vi.unstubAllGlobals()
  sessionStorage.clear()
})
it('正文只按确切关系读取，撤权后同时收起来源和原文', async () => {
  const log = serving()
  const { client, lock, resume } = mount()
  await visit()
  expect(await screen.findByText('首行运输许可')).toBeVisible()
  expect(screen.getAllByText(/2027年1月1日/).length).toBeGreaterThan(0)
  lock()
  expect(screen.getByText('运输许可公告')).not.toBeVisible()
  resume()
  expect(screen.getByText('运输许可公告')).toBeVisible()
  log.hidden = true
  await client.invalidateQueries({ queryKey: ['object'] })
  await waitFor(() => expect(screen.queryByText('首行运输许可')).toBeNull())
  expect(screen.queryByText('运输许可公告')).toBeNull()
  expect(log.writes).toBe(1)
})
it('丢包重开后只查原号，刷新失败仍留回执，换号不继承', async () => {
  const log = serving(true)
  const { switchAccount } = mount()
  await visit()
  expect(await screen.findByText(/原文读取结果待核/)).toBeVisible()
  await click('图谱')
  await click('图谱')
  await click('查回读取结果')
  expect(await screen.findByText(/读取回执已确认/)).toBeVisible()
  expect(screen.getByText(new RegExp(log.op))).toBeVisible()
  expect([log.reads, log.writes]).toEqual([1, 1])
  switchAccount()
  expect(screen.queryByText(new RegExp(log.op))).toBeNull()
})

it('问题说明单独确认。回包中断只查本人原号，最新状态失败仍见回执', async () => {
  const origin = serving()
  const prior = globalThis.fetch
  const writes: Record<string, unknown>[] = []
  const feedback = id()
  const values = { feedback, domain: 'transport', revision: 1, action: 'report', recorded: now }
  let lookups = 0
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url === base + '/assertions/' + link.assertion + '/feedback') {
      writes.push(JSON.parse(String(init.body)))
      throw new Error('lost')
    }
    if (writes[0] && url === root + '/feedback-receipts/' + writes[0].operation) {
      lookups++
      return Response.json({ ...values, operation: writes[0].operation })
    }
    return lookups ? Response.json({ code: 'offline' }, { status: 503 }) : prior(url, init)
  })
  const { switchAccount } = mount()
  await click('图谱')
  await click(/联营.*C-1/)
  await click('关系图')
  await click(/受托承运/)
  await click('反馈问题')
  fireEvent.change(await screen.findByLabelText('问题说明'), { target: { value: '日期不符' } })
  await click('核对反馈')
  const submit = await screen.findByRole('button', { name: '确认提交反馈' })
  expect(submit).toBeDisabled()
  fireEvent.click(screen.getByLabelText('仅提交以上说明和所选公共出处'))
  fireEvent.click(submit)
  await click('按原号查反馈')
  expect(await screen.findByText(/反馈回执已确认/)).toBeVisible()
  expect(screen.getByText(new RegExp(String(writes[0].operation)))).toBeVisible()
  expect(writes).toEqual([
    {
      operation: expect.any(String),
      support: source.id,
      at: null,
      expected: 2,
      digest: hash,
      message: '日期不符',
      disclose: true,
    },
  ])
  expect([lookups, origin.writes]).toEqual([1, 0])
  switchAccount()
  expect(screen.queryByText(new RegExp(feedback))).toBeNull()
})

it('从消息重开时首屏保持一致，浏览器接手后只恢复本账号的待查原号', async () => {
  const op = id()
  const feedback = id()
  sessionStorage.setItem('library.graph.feedback.' + owner, op)
  const page = (
    <QueryClientProvider client={new QueryClient()}>{open(owner, feedback)}</QueryClientProvider>
  )
  expect(renderToString(page)).not.toContain(op)
  const log = serving()
  render(page)
  expect(await screen.findByText(new RegExp(op))).toBeVisible()
  expect(screen.getByRole('button', { name: '按原号查反馈' })).toBeVisible()
  expect(log.writes).toBe(0)
})

it('反馈选中出处在提交时被撤回，只保留本人说明并禁止再次确认原件', async () => {
  serving()
  const prior = globalThis.fetch
  const doc = base + '/assertions/' + link.assertion
  let writes = 0
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url === doc + '/feedback') {
      writes++
      return Response.json({ code: 'changed' }, { status: 409 })
    }
    if (writes && url === doc) return Response.json({ code: 'unavailable' }, { status: 404 })
    return prior(url, init)
  })
  const { switchAccount } = mount()
  for (const b of ['图谱', /联营.*C-1/, '关系图', /受托承运/, '反馈问题']) await click(b)
  fireEvent.change(await screen.findByLabelText('问题说明'), {
    target: { value: '请核对这段期间' },
  })
  await click('核对反馈')
  fireEvent.click(screen.getByLabelText('仅提交以上说明和所选公共出处'))
  await click('确认提交反馈')
  await waitFor(() => expect(screen.queryByText('运输许可公告')).toBeNull())
  expect(await screen.findByDisplayValue('请核对这段期间')).toBeVisible()
  expect(screen.queryByRole('button', { name: '确认提交反馈' })).toBeNull()
  expect(writes).toBe(1)
  switchAccount()
  expect(screen.queryByDisplayValue('请核对这段期间')).toBeNull()
})

it('本人从反馈号补充，写回一次并更新原进度，收件不代替本次披露确认', async () => {
  serving()
  const prior = globalThis.fetch
  const feedback = id()
  const target = root + '/feedback/' + feedback
  const writes: Record<string, unknown>[] = []
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url !== target) return prior(url, init)
    if (init.method === 'POST') {
      writes.push(JSON.parse(String(init.body)))
      return Response.json({
        feedback,
        domain: 'transport',
        operation: writes[0].operation,
        action: 'supplement',
        revision: 4,
        recorded: now,
      })
    }
    const steps = ['report', 'accept', 'request', ...(writes.length ? ['supplement'] : [])]
    return Response.json({
      feedback,
      domain: 'transport',
      support: source.id,
      assertion: link.assertion,
      reported: 2,
      updated: now,
      revision: steps.length,
      action: steps.at(-1),
      current: link,
      citation: source,
      at: null,
      changed: false,
      digest: hash,
      history: steps.map((action, i) => ({
        action,
        revision: i + 1,
        recorded: now,
        observed: 2,
        notice: i === 1 || i === 2 ? 'received' : null,
        message: ['期间不清楚', '已收', '请说明原日期', '应为月初'][i],
      })),
    })
  })
  render(
    <QueryClientProvider client={new QueryClient()}>{open(owner, feedback)}</QueryClientProvider>,
  )
  const input = await screen.findByLabelText('补充说明')
  const submit = screen.getByRole('button', { name: '提交补充' })
  fireEvent.change(input, { target: { value: '应为月初' } })
  expect(submit).toBeDisabled()
  fireEvent.click(screen.getByLabelText('确认只向治理人员提交以上说明'))
  fireEvent.click(submit)
  expect(await screen.findByText('应为月初', { selector: 'li p' })).toBeVisible()
  expect(screen.queryByLabelText('补充说明')).toBeNull()
  expect(writes).toEqual([
    {
      operation: expect.any(String),
      message: '应为月初',
      expected: 3,
      digest: hash,
      disclose: true,
    },
  ])
})
