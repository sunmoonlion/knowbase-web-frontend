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
const open = (actor: string | null = owner) => (
  <NextIntlClientProvider locale="zh-CN" messages={{}} timeZone="Asia/Shanghai">
    <MenuOwner.Provider value={actor}>
      <GraphPanel csrfToken="test" />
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
