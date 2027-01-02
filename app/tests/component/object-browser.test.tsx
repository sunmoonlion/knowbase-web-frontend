import { renderToString } from 'react-dom/server'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { afterEach, expect, it, vi } from 'vitest'
import { MenuOwner } from '@/components/platform/owner-boundary'
import { GraphPanel } from '@/features/library/ui/object-browser'

vi.mock('@/i18n/navigation', () => ({ Link: 'a' }))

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

function pendingAssociation() {
  const path = root + '/personal'
  const sheet = {
    material,
    version: 1,
    edition,
    holding: id(),
    title: '独立核对.csv',
    disclosed: '2026-12-15',
    updated: now,
    digest: hash,
  }
  const candidate = id()
  const item = {
    sheet,
    candidate,
    digest: hash,
    revision: 0,
    state: 'pending',
    clue: {
      field: 'subject',
      value: '运输试验',
      period_start: null,
      period_end: null,
      rule: null,
      suggestion: null,
      term: null,
    },
    target: null,
    term: null,
    role: null,
    last: null,
  }
  return { path, item, candidate }
}

it('本人暂缓断线只查原号，随后刷新失败仍保留本人的回执，换人不带出', async () => {
  const { path, item, candidate } = pendingAssociation()
  let operation = ''
  let submitted = 0
  let lookups = 0
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url === root) return Response.json([])
    if (url === path && init.method === 'POST') {
      const body = JSON.parse(String(init.body))
      operation = body.operation
      expect(body).toEqual({
        operation,
        candidate,
        material,
        version: 1,
        digest: hash,
        expected: 0,
        action: 'defer',
      })
      submitted++
      throw Error('lost after send')
    }
    if (operation && url === path + '/operations/' + operation) {
      lookups++
      return Response.json({ operation, candidate, action: 'defer', revision: 1, recorded: now })
    }
    if (url === path + '?pending=true' && !lookups)
      return Response.json({ sheet: null, items: [item], next_cursor: null })
    return Response.json({ code: 'closed' }, { status: 503 })
  })
  const ui = mount()
  await click('图谱')
  await click('本人待核对')
  expect(await screen.findByText(/运输试验/)).toBeVisible()
  await click('暂缓')
  expect(await screen.findByText(/关联决定结果待核/)).toBeVisible()
  await click('图谱')
  await click('图谱')
  await click('本人待核对')
  await click('查回关联决定')
  expect(await screen.findByText(/已查到关联回执，最新状态暂时不可用/)).toBeVisible()
  expect(screen.getByText(new RegExp(operation))).toBeVisible()
  expect(screen.queryByText(/运输试验/)).not.toBeInTheDocument()
  expect([submitted, lookups]).toEqual([1, 1])
  ui.switchAccount()
  expect(screen.queryByText(new RegExp(operation))).not.toBeInTheDocument()
})

it('同一项决定过期后显示修订差异，再查时已撤权则不留原件信息', async () => {
  const { item, path } = pendingAssociation()
  const log = { writes: 0, removed: false }
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url === root) return Response.json([])
    if (url === path && init.method === 'POST') {
      log.writes++
      return Response.json({ code: 'evidence_changed' }, { status: 409 })
    }
    if (!log.removed && url === path + '?pending=true') {
      const fresh = {
        ...item,
        revision: 1,
        digest: 'f'.repeat(64),
        clue: { ...item.clue, value: '已更正的名称' },
      }
      return Response.json({ sheet: null, items: [log.writes ? fresh : item], next_cursor: null })
    }
    return Response.json({ code: 'unavailable' }, { status: 403 })
  })
  const ui = mount()
  await click('图谱')
  await click('本人待核对')
  await click('排除这一组合')
  expect(await screen.findByText(/提交时本人修订 0.*当前修订 1.*证据已变化/)).toBeVisible()
  expect(screen.queryByText(/运输试验/)).not.toBeInTheDocument()
  expect(screen.getByText(/已更正的名称/)).toBeVisible()
  log.removed = true
  await ui.client.refetchQueries({ queryKey: ['object'] })
  await waitFor(() => expect(screen.queryByText(/已更正的名称/)).not.toBeInTheDocument())
  expect(screen.queryByText(/提交时本人修订/)).not.toBeInTheDocument()
  expect(log.writes).toBe(1)
})

it('只有本人确认才新建私人对象，保存后不连带提交其他候选', async () => {
  const { item, path, candidate } = pendingAssociation()
  const other = { ...item, candidate: id(), clue: { ...item.clue, value: '第二件' } }
  const writes: unknown[] = []
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url === root) return Response.json([])
    if (url === path + '/objects') return Response.json({ items: [], next_cursor: null })
    if (url === path + '?pending=true')
      return Response.json({
        sheet: null,
        items: writes.length ? [other] : [item, other],
        next_cursor: null,
      })
    if (url === path && init.method === 'POST') {
      const request = JSON.parse(String(init.body))
      writes.push(request)
      return Response.json({
        operation: request.operation,
        candidate,
        revision: 1,
        action: 'create',
        recorded: now,
      })
    }
    return Response.json({ code: 'closed' }, { status: 403 })
  })
  mount()
  await click('图谱')
  await click('本人待核对')
  fireEvent.click((await screen.findAllByRole('button', { name: '核对并关联' }))[0])
  await click('新建私人对象')
  fireEvent.change(screen.getByLabelText('私人对象名称'), { target: { value: '河畔馆' } })
  fireEvent.change(screen.getByLabelText('对象类型'), { target: { value: '展馆' } })
  expect(writes).toHaveLength(0)
  await click('确认关联')
  expect(await screen.findByText(/已新建并关联/)).toBeVisible()
  expect(writes).toEqual([
    {
      operation: expect.any(String),
      candidate,
      material,
      version: 1,
      expected: 0,
      digest: hash,
      action: 'create',
      role: 'about',
      label: '河畔馆',
      entity: '展馆',
      term: { since: '2026-12-15T00:00:00Z', until: null, precision: 'day', ending: 'unknown' },
    },
  ])
  expect(await screen.findByText(/第二件/)).toBeVisible()
  expect(screen.queryByText(/运输试验/)).not.toBeInTheDocument()
})

it('本人核对只引用已获准的那一行，理由随决定提交，失效后只保留回执', async () => {
  const { item, candidate, path } = pendingAssociation()
  const citation = {
    work: id(),
    position: 0,
    read: id(),
    reading: id(),
    edition: 2,
    line: 5,
    text: '第五行的试验场',
  }
  const proposal = { ...item, clue: { ...item.clue, field: 'entity', citation } }
  const posts: unknown[] = []
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url === root) return Response.json([])
    if (url === path && init.method === 'POST') {
      const body = JSON.parse(String(init.body))
      posts.push(body)
      return Response.json({
        operation: body.operation,
        candidate,
        action: 'exclude',
        revision: 1,
        recorded: now,
      })
    }
    if (url === path + '?pending=true')
      return Response.json({
        sheet: null,
        items: posts.length ? [] : [proposal],
        next_cursor: null,
      })
    return Response.json({}, { status: 404 })
  })
  mount()
  await click('图谱')
  await click('本人待核对')
  expect(await screen.findByText(citation.text)).toBeVisible()
  expect(screen.getByRole('link', { name: /回到整理/ })).toHaveAttribute(
    'href',
    '/library?organization_work=' + citation.work,
  )
  expect(screen.getByRole('button', { name: '排除这一组合' })).toBeDisabled()
  fireEvent.change(screen.getByLabelText('核对理由'), { target: { value: '  不同机构  ' } })
  await click('排除这一组合')
  expect(await screen.findByText(/已排除/)).toBeVisible()
  expect(posts).toEqual([
    {
      operation: expect.any(String),
      material,
      version: 1,
      candidate,
      digest: hash,
      expected: 0,
      action: 'exclude',
      reason: '不同机构',
    },
  ])
  expect(screen.queryByText(citation.text)).toBeNull()
})

it('关系候选由本人选定方向、双方和生效日期，断线只查同号', async () => {
  const { path, item, candidate } = pendingAssociation()
  const citation = {
    work: id(),
    reading: id(),
    edition: 1,
    position: 3,
    read: id(),
    line: 3,
    text: '材料第三行',
    pair: { left: '甲', right: '乙' },
  }
  const row = { ...item, clue: { ...item.clue, field: 'relation', value: '归属', citation } }
  const predicate = {
    domain: 'registry',
    rule: id(),
    predicate: 'located',
    label: '所在地区',
    source: 'hospital',
    target: 'area',
    source_label: '医院',
    target_label: '地区',
    zone: 'Asia/Shanghai',
    since: now,
    until: null,
    exclusive: true,
  }
  const source = { identity: id(), authority: id(), domain: null }
  const target = { identity: id(), authority: id(), domain: 'registry' }
  const sideCalls = new Set<string>()
  const posts: Record<string, string>[] = []
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url === root) return Response.json([])
    if (url === path + '/predicates') return Response.json([predicate])
    if (url.startsWith(path + '/objects?')) {
      const params = new URL(url, location.origin).searchParams
      if (params.get('rule') !== predicate.rule || params.get('predicate') !== 'located')
        return Response.json({}, { status: 404 })
      const side = params.get('side') ?? ''
      sideCalls.add(side)
      const a = side === 'source'
      return Response.json({
        items: [
          {
            ...(a ? source : target),
            entity: a ? '医院' : 'area',
            label: a ? '北院' : '东区',
            namespace: null,
            identifier: null,
            zone: 'UTC',
            term: null,
          },
        ],
        next_cursor: null,
      })
    }
    if (url === path && init.method === 'POST') {
      posts.push(JSON.parse(String(init.body)))
      throw Error('lost')
    }
    if (posts[0] && url === path + '/operations/' + posts[0].operation)
      return Response.json({
        operation: posts[0].operation,
        candidate,
        action: 'connect',
        revision: 1,
        recorded: now,
      })
    if (url === path + '?pending=true')
      return Response.json({ sheet: null, items: posts.length ? [] : [row], next_cursor: null })
    return Response.json({}, { status: 404 })
  })
  mount()
  await click('图谱')
  await click('本人待核对')
  expect(await screen.findByText(/甲 → 归属 → 乙/)).toBeVisible()
  fireEvent.change(screen.getByLabelText('核对理由'), { target: { value: '在本时段有效' } })
  await click('核对关系')
  expect(screen.queryByRole('button', { name: '新建私人对象' })).toBeNull()
  const select = await screen.findByLabelText('关系类型')
  const option = screen.getByRole('option', { name: /所在地区/ }) as HTMLOptionElement
  fireEvent.change(select, { target: { value: option.value } })
  await click(/北院/)
  expect(screen.getByRole('button', { name: '确认个人关系' })).toBeDisabled()
  await click(/东区/)
  expect(sideCalls).toEqual(new Set(['source', 'target']))
  fireEvent.change(screen.getByLabelText(/生效日期/), { target: { value: '2027-03-01' } })
  expect(posts).toHaveLength(0)
  await click('确认个人关系')
  expect(await screen.findByText(/关联决定结果待核/)).toBeVisible()
  await click('查回关联决定')
  expect(await screen.findByText(/已确认个人关系/)).toBeVisible()
  expect(posts).toEqual([
    {
      operation: expect.any(String),
      material,
      version: 1,
      candidate,
      digest: hash,
      expected: 0,
      action: 'connect',
      domain: predicate.domain,
      rule: predicate.rule,
      predicate: 'located',
      source,
      target,
      term: {
        since: '2027-03-01T00:00:00+08:00',
        until: null,
        ending: 'unknown',
        precision: 'day',
      },
      reason: '在本时段有效',
    },
  ])
})

it('我的关联对象按原修订取证、返回和展开相邻项，撤权及换人关闭旧详情', async () => {
  const { path, item } = pendingAssociation()
  const graph = path + '/graph'
  const current = {
    ...hit,
    domain: null,
    entity: '承运商',
    label: '班线',
    identifier: hit.identity,
    namespace: 'personal',
  }
  const neighbor = {
    ...current,
    label: '北线',
    identity: link.target,
    identifier: link.target,
    entity: '路线',
  }
  const arc = {
    ...link,
    subject_name: { label: current.label, identifier: current.identifier, namespace: 'personal' },
    target_name: { label: neighbor.label, identifier: neighbor.identifier, namespace: 'personal' },
  }
  const asObject = (node: typeof current) => ({
    identity: node.identity,
    authority: node.identity,
    domain: null,
    zone: 'UTC',
    label: node.label,
    identifier: null,
    namespace: null,
    term: null,
    entity: node.entity,
  })
  const evidence = {
    ...item,
    candidate: arc.assertion,
    revision: arc.revision,
    state: 'linked',
    connection: {
      rule: arc.rule,
      domain: 'transport',
      predicate: arc.predicate,
      label: arc.caption,
      zone: arc.zone,
      source: 'carrier',
      target: 'line',
      source_label: '承运商',
      target_label: '路线',
      exclusive: false,
      since: now,
      until: null,
      origin: asObject(current),
    },
    target: asObject(neighbor),
    term: { since: now, precision: 'day', until: null, ending: 'ongoing' },
    clue: {
      ...item.clue,
      field: 'relation',
      citation: {
        work: id(),
        position: 3,
        read: id(),
        reading: id(),
        edition: 2,
        line: 8,
        text: '第八行核对',
        pair: { left: '甲', right: '乙' },
      },
    },
  }
  let hidden = false
  let stale = true
  const calls: string[] = []
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url === root) return Response.json([])
    calls.push(init?.method ?? 'GET')
    if (hidden) return Response.json({}, { status: 403 })
    const request = new URL(url, location.origin)
    if (request.pathname === graph + '/records') {
      return Response.json({ items: [current], entities: ['承运商', '路线'], next_cursor: null })
    }
    if (request.pathname.startsWith(graph + '/records/')) {
      const node = request.pathname.endsWith(current.identity) ? current : neighbor
      return Response.json({ ...node, names: [] })
    }
    if (request.pathname === graph + '/assertions')
      return Response.json({ items: [arc], next_cursor: null })
    const params = request.searchParams
    if (
      request.pathname === path &&
      params.get('identity') === current.identity &&
      params.get('candidate') === arc.assertion &&
      params.get('revision') === '2'
    )
      return Response.json({
        items: [stale ? { ...evidence, revision: 3 } : evidence],
        sheet: null,
        next_cursor: null,
      })
    return Response.json({}, { status: 404 })
  })
  const app = mount()
  await click('图谱')
  await click('我的关联对象')
  await click(/班线.*承运商/)
  await click('时间轴')
  await click(/受托承运/)
  await screen.findByText(/无法读取当前范围/)
  expect(screen.queryByText('第八行核对')).toBeNull()
  stale = false
  await click('重新查询')
  expect(await screen.findByText('第八行核对')).toBeVisible()
  const backs = screen.getAllByRole('button', { name: /返回关系/ })
  expect(backs).toHaveLength(2)
  fireEvent.click(backs[1])
  await click(/展开相邻对象.*北线/)
  await screen.findByText('北线', { selector: 'h3' })
  await click(/收起对象/)
  expect(await screen.findByRole('button', { name: '时间轴' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await click(/受托承运/)
  await screen.findByText('第八行核对')
  hidden = true
  await app.client.refetchQueries({ queryKey: ['object'] })
  await waitFor(() => expect(screen.queryByText('第八行核对')).toBeNull())
  expect(screen.queryByText('承运商')).toBeNull()
  app.switchAccount()
  expect(screen.queryByText('班线')).toBeNull()
  expect(new Set(calls)).toEqual(new Set(['GET']))
})
