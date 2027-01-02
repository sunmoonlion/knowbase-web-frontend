'use client'

import { useState } from 'react'
import { button, input, dateAt } from '@/components/common/object-evidence'
import { GraphFailure } from '@/components/common/object-view'
import type { Direction, Identity, Predicate } from '@/contracts/personal-objects'
import { usePredicates } from '../api/personal-objects'
import { Name, Picker, usePeriod, type Props } from './association-editor'

function keyOf(item: Predicate) {
  return item.rule + '/' + item.predicate
}
function reference({ identity, authority, domain }: Identity) {
  return { identity, authority, domain }
}

function Ends({ actor, zh, sheet, send, row, kind }: Props & { kind: Predicate }) {
  const [a, start] = useState<Identity | null>(row?.connection?.origin ?? null)
  const [b, end] = useState<Identity | null>(row?.target ?? null)
  const period = usePeriod(
    zh,
    kind.zone,
    sheet,
    kind.zone === row?.connection?.zone ? row.term : null,
  )
  const valid = a && b && a.identity !== b.identity && period.valid
  function endpoint(
    side: Direction['side'],
    choice: Identity | null,
    choose: (x: Identity | null) => void,
  ) {
    const source = side === 'source'
    const label = source ? (zh ? '起点' : 'From') : zh ? '终点' : 'To'
    const select = (item: Identity | null) => {
      choose(item)
      period.changeTarget()
    }
    return (
      <fieldset className="min-w-0 space-y-2 rounded-md border p-2">
        <legend>
          {label} · {source ? kind.source_label : kind.target_label}
        </legend>
        {choice ? (
          <>
            <Name item={choice} zh={zh} />
            <button className={button} type="button" onClick={() => select(null)}>
              {zh ? '更换' + label : 'Change ' + label.toLowerCase()}
            </button>
          </>
        ) : (
          <Picker
            actor={actor}
            zh={zh}
            choose={select}
            filter={{ rule: kind.rule, predicate: kind.predicate, side }}
          />
        )}
      </fieldset>
    )
  }
  function confirm() {
    if (!valid || !a || !b) return
    send({
      action: 'connect',
      domain: kind.domain,
      rule: kind.rule,
      predicate: kind.predicate,
      source: reference(a),
      target: reference(b),
      term: period.value,
    })
  }
  return (
    <>
      <p>
        {zh ? '规则适用期' : 'Rule period'} · {dateAt(kind.since, zh)} —{' '}
        {kind.until ? dateAt(kind.until, zh) : '…'}
      </p>
      <p className="text-xs break-all">
        {zh ? '规则修订' : 'Rule'} · {kind.rule}
      </p>
      {kind.exclusive && (
        <p>
          {zh
            ? '同一时段只能有一个有效终点。重叠时须核对。'
            : 'Only one endpoint may be active at a time. Review overlaps.'}
        </p>
      )}
      <div className="grid min-w-0 [grid-template-columns:repeat(auto-fit,minmax(min(100%,15rem),1fr))] gap-3">
        {endpoint('source', a, start)}
        {endpoint('target', b, end)}
      </div>
      {a && b && (
        <p>
          {a.label} → {kind.label} → {b.label}
        </p>
      )}
      {period.fields}
      <button className={button} type="button" disabled={!valid} onClick={confirm}>
        {zh ? '确认个人关系' : 'Confirm personal relation'}
      </button>
    </>
  )
}

export function ConnectionEditor(props: Props) {
  const { actor, row, zh, cancel } = props
  const view = usePredicates(actor)
  const [picked, select] = useState(row?.connection ? keyOf(row.connection) : '')
  const kind = view.data?.find((i) => keyOf(i) === picked)
  return (
    <div className="min-w-0 space-y-3 border-l-2 pl-3">
      <p>
        {zh
          ? '请按原文核对关系方向。确认结果仅本人可见。'
          : 'Verify the direction against the source. Only you can see this relation.'}
      </p>
      {view.isError ? (
        <GraphFailure zh={zh} reload={() => void view.refetch()} />
      ) : !view.data ? (
        <p role="status">{zh ? '正在核对规则…' : 'Checking rules…'}</p>
      ) : view.data.length === 0 ? (
        <p>
          {zh
            ? '暂无可用的关系类型。可暂缓或排除。'
            : 'No available relationship types. You can defer or exclude this suggestion.'}
        </p>
      ) : (
        <>
          <label className="block min-w-0">
            {zh ? '关系类型' : 'Relation type'}
            <select
              className={input + ' max-w-full'}
              value={kind ? picked : ''}
              onChange={(e) => select(e.target.value)}
            >
              <option value="">{zh ? '选择关系及方向' : 'Choose type and direction'}</option>
              {view.data.map((v) => (
                <option key={keyOf(v)} value={keyOf(v)}>
                  {v.source_label} → {v.label} → {v.target_label} · {v.domain}
                </option>
              ))}
            </select>
          </label>
          {picked && !kind && (
            <p role="alert">
              {zh ? '规则已变更，请重新选择。' : 'The rule changed. Select it again.'}
            </p>
          )}
          {kind && <Ends key={picked} {...props} kind={kind} />}
        </>
      )}
      <button className={button} type="button" onClick={cancel}>
        {zh ? '取消' : 'Cancel'}
      </button>
    </div>
  )
}
