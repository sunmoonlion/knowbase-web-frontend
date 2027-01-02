'use client'

import { useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import type { Area, Profile } from '@/contracts/object-view'
import { graphOptions, suffix, type Link, type GraphAPI } from '@/lib/object-queries'
import { button, dateAt, input, PeriodText, Title, describe } from './object-evidence'

export type Selection = { item: Link; at: string }
type Props = {
  related?: (id: string, at: string) => ReactNode
  area?: Area
  api: GraphAPI
  zh: boolean
  detail: (props: Selection) => ReactNode
}
type Mode = 'list' | 'relations' | 'timeline'
type Frame = {
  id: string
  mode: Mode
  direction: string
  predicate: string
  pages: string[]
  selected: string
}
const first = { mode: 'list', direction: 'both', predicate: '', pages: [], selected: '' } as const

export function Paging({
  zh,
  pages,
  next,
  change,
}: {
  zh: boolean
  pages: string[]
  next: string | null
  change: (pages: string[]) => void
}): React.JSX.Element | null {
  if (!pages.length && !next) return null
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        className={button}
        disabled={!pages.length}
        onClick={() => change(pages.slice(0, -1))}
      >
        {zh ? '上一页' : 'Previous'}
      </button>
      <span>{pages.length + 1}</span>
      <button
        type="button"
        className={button}
        disabled={!next}
        onClick={() => {
          if (next) change([...pages, next])
        }}
      >
        {zh ? '下一页' : 'Next'}
      </button>
    </div>
  )
}

export function GraphFailure({
  zh,
  reload,
}: {
  zh: boolean
  reload: () => void
}): React.JSX.Element {
  return (
    <div className="space-y-2">
      <p role="alert">
        {zh
          ? '无法读取当前范围。请重新核对权限和筛选。'
          : 'Could not load this selection. Check access and filters.'}
      </p>
      <button type="button" className={button} onClick={reload}>
        {zh ? '重新查询' : 'Reload'}
      </button>
    </div>
  )
}

function Names({
  zh,
  item,
}: {
  zh: boolean
  item: Profile & { pending?: number }
}): React.JSX.Element {
  return (
    <div className="min-w-0 space-y-3">
      <h3 className="text-lg font-semibold">{item.label}</h3>
      <p>
        {item.namespace} · {item.identifier}
      </p>
      <p className="text-sm">
        {zh ? '已确认关系' : 'Confirmed relations'} {item.relations}
        {item.pending !== undefined && (
          <>
            {' '}
            · {zh ? '待核' : 'Review'} {item.pending}
          </>
        )}
      </p>
      <p className="text-sm">
        {zh ? '更新于' : 'Updated'} {dateAt(item.updated, zh)}
      </p>
      {item.names.length > 0 && (
        <details open>
          <summary className="cursor-pointer py-2 font-medium">
            {zh ? '名称和标识沿革' : 'Names and identifiers'}
          </summary>
          <p className="text-xs">{item.identity}</p>
          <ol className="divide-y">
            {item.names.map((n) => (
              <li className="space-y-1 py-3" key={[n.edition, n.identifier, n.recorded].join('/')}>
                <p>
                  {n.label} · {n.namespace} · {n.identifier}
                </p>
                <PeriodText zh={zh} value={n} />
                <p className="text-sm">
                  {n.reliable
                    ? zh
                      ? '可靠标识'
                      : 'Reliable identifier'
                    : zh
                      ? '已人工核对'
                      : 'Manually reviewed'}{' '}
                  · {zh ? '第 ' + n.version + ' 版' : 'Version ' + n.version}
                </p>
                <p className="text-xs opacity-80">
                  {n.edition} · {n.field}
                </p>
              </li>
            ))}
          </ol>
        </details>
      )}
    </div>
  )
}

export const statusLabels = {
  checking: ['待复核', 'Pending'],
  conflict: ['有冲突', 'Conflict'],
  active: ['已生效', 'Active'],
  updating: ['待同步', 'Updating'],
  inactive: ['未生效', 'Inactive'],
}
export function Status({ zh, item }: { zh: boolean; item: Link }): React.JSX.Element {
  return (
    <span className="text-sm">
      {item.state && statusLabels[item.state][zh ? 0 : 1]}{' '}
      {item.pending ? (zh ? '待核 ' + item.pending : 'Pending ' + item.pending) : ''} ·{' '}
      {zh ? '依据' : 'Sources'} {item.basis}
    </span>
  )
}

function selection(row: Link): string {
  return row.assertion + '/' + row.revision
}

function Groups({
  zh,
  items,
  frame,
  change,
  open,
}: {
  zh: boolean
  items: Link[]
  frame: Frame
  change: (patch: Partial<Frame>) => void
  open: (id: string) => void
}): React.JSX.Element {
  const timeline = frame.mode === 'timeline'
  const groups = new Map<string, Link[]>()
  for (const row of items) {
    const key = timeline ? row.since : (row.target ? 'relation/' : 'attribute/') + row.predicate
    const group = groups.get(key) ?? []
    group.push(row)
    groups.set(key, group)
  }
  return (
    <>
      {Array.from(groups, ([key, entries]) => (
        <section key={key} className="min-w-0 space-y-2">
          <h4 className="text-sm font-semibold">
            {timeline ? dateAt(key, zh, entries[0].zone) : entries[0].caption}
          </h4>
          <ul className="ml-1 space-y-3 border-l-2 pl-3">
            {entries.map((row) => {
              const neighbor = row.subject === frame.id ? row.target : row.subject
              return (
                <li key={row.assertion} className="space-y-1">
                  <button
                    type="button"
                    aria-pressed={frame.selected === selection(row)}
                    className="block w-full space-y-2 rounded-lg border p-3 text-left hover:bg-slate-500/10 aria-pressed:border-current"
                    onClick={() => change({ selected: selection(row) })}
                  >
                    <Title zh={zh} item={row} />
                    <PeriodText zh={zh} value={row} />
                    <br />
                    <Status zh={zh} item={row} />
                  </button>
                  {neighbor && neighbor !== frame.id && (
                    <button
                      type="button"
                      className="min-h-11 px-1 text-sm underline"
                      onClick={() => open(neighbor)}
                    >
                      {zh ? '展开相邻对象' : 'Expand neighbor'} ·{' '}
                      {row.subject === neighbor
                        ? describe(row.subject_name)
                        : row.target_name && describe(row.target_name)}{' '}
                      · {neighbor.slice(0, 8)}
                    </button>
                  )}
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </>
  )
}

function Inspector({
  zh,
  api,
  detail,
  related,
  at,
  frame,
  open,
  change,
  back,
}: {
  zh: boolean
  api: GraphAPI
  detail: Props['detail']
  related: Props['related']
  at: string
  frame: Frame
  open: (id: string) => void
  change: (patch: Partial<Frame>) => void
  back: () => void
}): React.JSX.Element {
  const { id, mode, direction, predicate, pages, selected } = frame
  const who = useQuery({
    ...graphOptions,
    queryKey: ['object', api.scope, id, at],
    queryFn: async () => {
      const value = await api.profile('/records/' + id + suffix({ at }))
      if (value.identity !== id) throw new Error('Identity changed')
      return value
    },
  })
  const url =
    '/assertions' + suffix({ identity: id, direction, predicate, at, cursor: pages.at(-1) })
  const rows = useQuery({
    ...graphOptions,
    queryKey: ['object', api.scope, url],
    enabled: mode !== 'list' && who.isSuccess,
    queryFn: async () => {
      const page = await api.links(url)
      if (page.items.some((r) => r.subject !== id && r.target !== id))
        throw new Error('Different center')
      return page
    },
  })
  const value = who.data
  const item = rows.data?.items.find((row) => selection(row) === selected)
  const close = () => change({ selected: '' })
  const goBack = selected ? close : back
  const actions = (
    <button type="button" className={button} onClick={goBack}>
      ← {selected ? (zh ? '返回关系' : 'Back to links') : zh ? '收起对象' : 'Back to previous view'}
    </button>
  )
  if (who.isError || !value)
    return (
      <div className="space-y-2">
        {actions}
        {who.isError ? (
          <GraphFailure zh={zh} reload={() => void who.refetch()} />
        ) : (
          <p role="status">{zh ? '正在查看对象…' : 'Loading object…'}</p>
        )}
      </div>
    )
  return (
    <>
      <div
        className={
          selected && !rows.isError && item
            ? 'hidden min-w-0 space-y-3 xl:block'
            : 'min-w-0 space-y-3'
        }
      >
        {actions}
        <h3 className="font-semibold">
          {value.label} · {value.identifier}
        </h3>
        <div className="flex flex-wrap gap-2">
          {(['list', 'relations', 'timeline'] as const).map((tab, i) => (
            <button
              type="button"
              key={tab}
              aria-pressed={mode === tab}
              className={button}
              onClick={() => change({ mode: tab, selected: '' })}
            >
              {(zh ? ['列表', '关系图', '时间轴'] : ['List', 'Relations', 'Timeline'])[i]}
            </button>
          ))}
        </div>
        {mode !== 'list' && (
          <>
            <div className="grid min-w-0 gap-2 sm:grid-cols-2">
              <label>
                {zh ? '方向' : 'Direction'}
                <select
                  className={input}
                  value={direction}
                  onChange={(e) => change({ direction: e.target.value, selected: '', pages: [] })}
                >
                  <option value="both">{zh ? '全部方向' : 'Both'}</option>
                  <option value="out">{zh ? '作为主体' : 'Outgoing'}</option>
                  <option value="in">{zh ? '作为目标' : 'Incoming'}</option>
                </select>
              </label>
              <label>
                {zh ? '关系或属性代码' : 'Relation or attribute code'}
                <input
                  className={input}
                  maxLength={48}
                  value={predicate}
                  onChange={(e) => change({ predicate: e.target.value, selected: '', pages: [] })}
                />
              </label>
            </div>
            {rows.isError ? (
              <GraphFailure
                zh={zh}
                reload={() => {
                  if (pages.length) change({ pages: [], selected: '' })
                  else void rows.refetch()
                }}
              />
            ) : rows.data ? (
              <>
                {!rows.data.items.length && (
                  <p>{zh ? '本范围内没有关联。' : 'No links in this scope.'}</p>
                )}
                <Groups zh={zh} frame={frame} items={rows.data.items} open={open} change={change} />
                <Paging
                  zh={zh}
                  pages={pages}
                  change={(pages) => change({ pages, selected: '' })}
                  next={rows.data.next_cursor}
                />
              </>
            ) : (
              <p role="status">{zh ? '正在读取关联…' : 'Loading links…'}</p>
            )}
          </>
        )}
      </div>
      <aside className="min-w-0 space-y-3 rounded-xl border p-3">
        {selected && item && mode !== 'list' && rows.isSuccess ? (
          <>
            <div className="xl:hidden">{actions}</div>
            {detail({ item, at })}
          </>
        ) : (
          <>
            <Names zh={zh} item={value} />
            {related?.(id, at)}
          </>
        )}
      </aside>
    </>
  )
}

export function ObjectBrowser({ zh, area, api, detail, related }: Props): React.JSX.Element {
  const [q, setQ] = useState('')
  const [keyword, type] = useState('')
  const [time, setTime] = useState('')
  const [entity, choose] = useState('')
  const [pages, page] = useState<string[]>([])
  const [trail, setTrail] = useState<Frame[]>([])
  const at = time ? new Date(time).toISOString() : ''
  const frame = trail.at(-1)
  const url = '/records' + suffix({ q, entity, at, cursor: pages.at(-1) })
  const list = useQuery({
    ...graphOptions,
    queryKey: ['object', api.scope, url],
    queryFn: () => api.list(url),
  })
  function reset(): void {
    page([])
    setTrail([])
  }
  function open(id: string): void {
    const index = trail.findIndex((f) => f.id === id)
    setTrail(
      index < 0
        ? [...trail, { ...first, id, pages: [], mode: trail.length ? 'relations' : 'list' }]
        : trail.slice(0, index + 1),
    )
  }
  function change(patch: Partial<Frame>): void {
    if (frame) setTrail([...trail.slice(0, -1), { ...frame, ...patch }])
  }
  const blocked = list.isError || !list.data
  const entities =
    area?.entities ??
    (!blocked && list.data.entities ? list.data.entities.map((code) => ({ code, name: code })) : [])
  const missing = !!entity && !entities.some((e) => e.code === entity)
  if (
    trail.length &&
    (list.isError || (list.data && !list.data.items.some((hit) => hit.identity === trail[0].id)))
  )
    setTrail([])
  const listPanel = (
    <section className="min-w-0 space-y-3">
      <form
        className="space-y-2"
        onSubmit={(e) => {
          e.preventDefault()
          setQ(keyword.trim())
          reset()
        }}
      >
        <label>
          {zh ? '对象名称、别名或标识' : 'Name, alias or identifier'}
          <input
            className={input}
            type="search"
            value={keyword}
            maxLength={200}
            onChange={(e) => type(e.target.value)}
          />
        </label>
        <button className={button}>{zh ? '搜索对象' : 'Search objects'}</button>
      </form>
      {list.isError ? (
        <GraphFailure
          zh={zh}
          reload={() => {
            reset()
            void list.refetch()
          }}
        />
      ) : !list.data ? (
        <p role="status">{zh ? '正在查询…' : 'Searching…'}</p>
      ) : (
        <>
          {!list.data.items.length && <p>{zh ? '没有匹配的对象。' : 'No matching objects.'}</p>}
          <ul className="divide-y">
            {list.data.items.map((hit) => (
              <li key={hit.identity}>
                <button
                  type="button"
                  className="block w-full space-y-1 rounded-lg px-2 py-3 text-left hover:bg-slate-500/10 aria-pressed:bg-sky-500/10"
                  aria-pressed={hit.identity === frame?.id}
                  onClick={() => open(hit.identity)}
                >
                  <strong>{hit.label}</strong>
                  <span className="block text-sm">
                    {entities.find((e) => e.code === hit.entity)?.name ?? hit.entity} ·{' '}
                    {hit.namespace} · {hit.identifier}
                  </span>
                  <span className="block text-sm">
                    {zh ? '关系' : 'Links'} {hit.relations} · {dateAt(hit.updated, zh)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <Paging
            zh={zh}
            pages={pages}
            change={(p) => {
              page(p)
              setTrail([])
            }}
            next={list.data.next_cursor}
          />
        </>
      )}
    </section>
  )
  return (
    <section className="min-w-0 space-y-4 [overflow-wrap:anywhere]">
      <div className="grid gap-3 sm:grid-cols-2">
        <label>
          {zh ? '对象类型' : 'Type'}
          <select
            value={entity}
            className={input}
            onChange={(e) => {
              choose(e.target.value)
              reset()
            }}
          >
            <option value="">{zh ? '全部类型' : 'All types'}</option>
            {missing && (
              <option value={entity} disabled>
                {zh ? '请重新选择类型' : 'Choose a type'}
              </option>
            )}
            {entities.map((e) => (
              <option key={e.code} value={e.code}>
                {e.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          {zh ? '有效时点（本地时间）' : 'Effective at (local time)'}
          <input
            type="datetime-local"
            className={input}
            value={time}
            onChange={(e) => {
              setTime(e.target.value)
              reset()
            }}
          />
        </label>
      </div>
      <div className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_minmax(0,1.4fr)]">
        <div className={frame && !blocked ? 'hidden min-w-0 xl:block' : 'min-w-0 xl:col-span-3'}>
          {listPanel}
        </div>
        {frame && !blocked && (
          <Inspector
            key={frame.id}
            {...{ zh, api, frame, at, detail, related, change, open }}
            back={() => setTrail(trail.slice(0, -1))}
          />
        )}
      </div>
    </section>
  )
}
