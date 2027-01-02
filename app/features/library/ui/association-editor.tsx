'use client'

import { useState } from 'react'
import type {
  Association,
  Identity,
  Role,
  Sheet,
  Choice,
  Direction,
} from '@/contracts/personal-objects'
import type { Period } from '@/contracts/object-view'
import { button, input, PeriodText } from '@/components/common/object-evidence'
import { GraphFailure, Paging } from '@/components/common/object-view'
import { useChoices } from '../api/personal-objects'

export const roles = {
  about: ['资料主题', 'About'],
  mentions: ['原文提及', 'Mentions'],
  source: ['资料来源', 'Source'],
}
export function Name({ item, zh }: { item: Identity; zh: boolean }): React.JSX.Element {
  return (
    <span className="block space-y-1 text-left break-all">
      <strong>{item.label}</strong> · {item.entity} ·{' '}
      {item.domain ?? (zh ? '私人对象' : 'Private object')}
      <span className="block text-sm">
        {item.identifier ? item.namespace + ' · ' + item.identifier : item.identity}
      </span>
      {item.term && <PeriodText zh={zh} value={{ ...item.term, zone: item.zone }} />}
    </span>
  )
}

type Context = { actor: string; zh: boolean }
export function Picker({
  filter,
  actor,
  zh,
  choose,
}: Context & { filter?: Direction; choose: (item: Identity) => void }): React.JSX.Element {
  const [text, type] = useState('')
  const [q, search] = useState('')
  const [pages, page] = useState<string[]>([])
  const view = useChoices(actor, q, pages.at(-1), filter)
  return (
    <div className="space-y-2">
      <label>
        {zh ? '名称或标识' : 'Name or identifier'}
        <input
          className={input}
          maxLength={200}
          value={text}
          onChange={(e) => type(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
              e.preventDefault()
              page([])
              search(text.trim())
            }
          }}
        />
      </label>
      <button
        type="button"
        className={button}
        onClick={() => {
          page([])
          search(text.trim())
        }}
      >
        {zh ? '查找对象' : 'Find objects'}
      </button>
      {view.isError ? (
        <GraphFailure zh={zh} reload={() => void view.refetch()} />
      ) : view.data ? (
        <>
          {!view.data.items.length ? (
            <p>
              {zh
                ? filter
                  ? '没有匹配对象。可在资料关联中新建相应类型的私人对象。'
                  : '没有可关联的对象。可新建私人对象。'
                : filter
                  ? 'No matches. Create a private object of this type under Material links.'
                  : 'No matches. You can create a private object.'}
            </p>
          ) : (
            view.data.items.map((item) => (
              <button
                key={item.authority}
                type="button"
                className={button + ' w-full justify-start'}
                onClick={() => choose(item)}
              >
                <Name item={item} zh={zh} />
              </button>
            ))
          )}
          <Paging zh={zh} pages={pages} change={page} next={view.data.next_cursor} />
        </>
      ) : (
        <p role="status">{zh ? '正在查找…' : 'Searching…'}</p>
      )}
    </div>
  )
}

// Use the offset at the selected civil midnight.
function midnight(day: string, zone: string): string {
  const format = new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'longOffset' })
  const date = day + 'T00:00:00'
  let iso = date + 'Z'
  if (zone === 'UTC') return iso
  for (let n = 0; n < 3; n++) {
    const offset = format
      .formatToParts(new Date(iso))
      .find((p) => p.type === 'timeZoneName')
      ?.value.slice(3)
    const next = date + (offset || 'Z')
    if (next === iso) break
    iso = next
  }
  return iso
}

export function usePeriod(zh: boolean, zone: string, sheet: Sheet, initial?: Period | null) {
  const [since, start] = useState(sheet.disclosed ?? '')
  const [ending, end] = useState<Period['ending']>('unknown')
  const [until, stop] = useState('')

  const [keep, preserve] = useState(!!initial)
  const valid = !!(keep || (since && (ending !== 'known' || (until && until > since))))
  const value: Period =
    keep && initial
      ? initial
      : {
          since: valid ? midnight(since, zone) : '',
          until: valid && ending === 'known' ? midnight(until, zone) : null,
          ending,
          precision: 'day',
        }
  const fields = (
    <>
      {initial && (
        <label className="flex min-h-11 items-center gap-2">
          <input type="checkbox" checked={keep} onChange={(e) => preserve(e.target.checked)} />
          {zh ? '沿用所示时段' : 'Keep shown period'}
        </label>
      )}
      {!keep && (
        <>
          <label>
            {zh ? '生效日期' : 'Effective from'} · {zone}
            <input
              className={input}
              type="date"
              value={since}
              onChange={(e) => start(e.target.value)}
            />
          </label>
          <label>
            {zh ? '结束情况' : 'End'}
            <select
              className={input}
              value={ending}
              onChange={(e) => end(e.target.value as Period['ending'])}
            >
              <option value="unknown">{zh ? '结束时间未知' : 'End unknown'}</option>
              <option value="ongoing">{zh ? '持续有效' : 'Ongoing'}</option>
              <option value="known">{zh ? '已知结束日期' : 'End date known'}</option>
            </select>
          </label>
          {ending === 'known' && (
            <label>
              {zh ? '结束日期（不含）' : 'Until (exclusive)'}
              <input
                className={input}
                type="date"
                value={until}
                onChange={(e) => stop(e.target.value)}
              />
            </label>
          )}
        </>
      )}
    </>
  )
  return { value, fields, valid, changeTarget: () => preserve(false) }
}

export type Props = Context & {
  sheet: Sheet
  row?: Association
  send: (choice: Choice) => void
  cancel: () => void
}
export function AssociationEditor({
  zh,
  actor,
  sheet,
  row,
  send,
  cancel,
}: Props): React.JSX.Element {
  const [selection, choose] = useState<Identity | 'new' | null>(
    row?.target ?? row?.clue.suggestion ?? null,
  )
  const [role, setRole] = useState<Role>(row?.role ?? 'about')
  const [label, name] = useState('')
  const [entity, category] = useState('')
  const zone = selection && selection !== 'new' ? selection.zone : 'UTC'
  const initial = row?.term ?? row?.clue.term
  const period = usePeriod(
    zh,
    zone,
    sheet,
    zone === (row?.target ?? row?.clue.suggestion)?.zone ? initial : null,
  )
  const valid =
    !!selection && (selection !== 'new' || (!!label.trim() && !!entity.trim())) && period.valid
  function save(): void {
    if (!selection || !valid) return
    const term = period.value
    if (selection === 'new')
      send({ action: 'create', role, term, label: label.trim(), entity: entity.trim() })
    else {
      const { identity, authority, domain } = selection
      send({ action: 'link', role, term, target: { identity, authority, domain } })
    }
  }
  function select(item: typeof selection): void {
    choose(item)
    period.changeTarget()
  }
  return (
    <div className="space-y-3 border-l-2 pl-3">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={button}
          aria-pressed={selection === null}
          onClick={() => select(null)}
        >
          {zh ? '关联已有对象' : 'Choose existing'}
        </button>
        <button
          type="button"
          className={button}
          aria-pressed={selection === 'new'}
          onClick={() => select('new')}
        >
          {zh ? '新建私人对象' : 'New private object'}
        </button>
      </div>
      {!selection ? (
        <Picker actor={actor} zh={zh} choose={select} />
      ) : (
        <>
          {selection === 'new' ? (
            <>
              <label>
                {zh ? '私人对象名称' : 'Private name'}
                <input
                  className={input}
                  value={label}
                  maxLength={200}
                  onChange={(e) => name(e.target.value)}
                />
              </label>
              <label>
                {zh ? '对象类型' : 'Object type'}
                <input
                  className={input}
                  value={entity}
                  maxLength={200}
                  onChange={(e) => category(e.target.value)}
                />
              </label>
            </>
          ) : (
            <Name item={selection} zh={zh} />
          )}
          <label>
            {zh ? '关联类型' : 'Role'}
            <select
              className={input}
              value={role}
              onChange={(e) => setRole(e.target.value as Role)}
            >
              {Object.entries(roles).map(([key, text]) => (
                <option key={key} value={key}>
                  {text[zh ? 0 : 1]}
                </option>
              ))}
            </select>
          </label>
          {period.fields}
        </>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={button} disabled={!valid} onClick={save}>
          {zh ? '确认关联' : 'Confirm link'}
        </button>
        <button type="button" className={button} onClick={cancel}>
          {zh ? '取消' : 'Cancel'}
        </button>
      </div>
    </div>
  )
}
