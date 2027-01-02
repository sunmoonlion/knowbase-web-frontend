'use client'

import { useState, useContext } from 'react'
import { useQuery } from '@tanstack/react-query'
import { graphOptions } from '@/lib/object-queries'
import { useLocale } from 'next-intl'
import { MenuOwner } from '@/components/platform/owner-boundary'
import { ObjectBrowser, GraphFailure, type Selection } from '@/components/common/object-view'
import {
  Location,
  Title,
  PeriodText,
  FactValue,
  button,
  input,
  dateAt,
} from '@/components/common/object-evidence'
import {
  areas,
  explain,
  graph,
  useEvidenceReader,
  type EvidenceReader,
} from '../api/object-browser'

const messages = {
  storage: ['无法保留操作号，尚未发起读取。', 'Could not save an operation ID. No request sent.'],
  unknown: [
    '原文读取结果待核，请按原操作号查询。',
    'The read result is unknown. Check the original ID.',
  ],
  closed: ['原依据已变化或不可用。', 'The evidence changed or is unavailable.'],
  missing: ['暂未查到本人的读取回执。', 'No receipt available for this account.'],
  invalid: ['请核对原操作号。', 'Check the original operation ID.'],
  latest: [
    '读取回执已确认，最新状态暂时不可用。',
    'Receipt found. The latest state is unavailable.',
  ],
}

function Receipt({ reader, zh }: { reader: EvidenceReader; zh: boolean }): React.JSX.Element {
  const { issue, pending, receipt, busy, lookup } = reader
  return (
    <div className="min-w-0 space-y-2 text-sm [overflow-wrap:anywhere]">
      {issue && <p role="alert">{messages[issue][zh ? 0 : 1]}</p>}
      {pending ? (
        <div>
          <p>
            {zh ? '原操作号' : 'Operation'} · {pending}
          </p>
          <button
            type="button"
            className={button}
            disabled={busy}
            onClick={() => void lookup(pending)}
          >
            {zh ? '查回读取结果' : 'Look up read result'}
          </button>
        </div>
      ) : (
        <details>
          <summary className="cursor-pointer py-2">
            {zh ? '查本人图谱读取回执' : 'My graph reading receipts'}
          </summary>
          <form
            className="mt-2 flex flex-wrap items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              void lookup(String(new FormData(e.currentTarget).get('operation')).trim())
            }}
          >
            <label>
              {zh ? '原操作号' : 'Operation ID'}
              <input className={input} name="operation" required maxLength={36} />
            </label>
            <button className={button} disabled={busy}>
              {zh ? '核对回执' : 'Check receipt'}
            </button>
          </form>
        </details>
      )}
      {receipt && (
        <p role="status">
          {zh ? '读取回执' : 'Read receipt'} · {dateAt(receipt.recorded, zh)} ·{' '}
          {zh ? '第 ' + receipt.version + ' 版' : 'Version ' + receipt.version} ·{' '}
          {receipt.operation}
          {receipt.content === null && (
            <> · {zh ? '查回仅显示回执，不重复读取。' : 'Lookup returns only the receipt.'}</>
          )}
        </p>
      )}
    </div>
  )
}

function Evidence({
  item,
  at,
  domain,
  zh,
  actor,
  reader,
}: Selection & {
  domain: string
  zh: boolean
  actor: string
  reader: EvidenceReader
}): React.JSX.Element {
  const query = useQuery({
    ...graphOptions,
    queryKey: ['object', actor, domain, item.assertion, item.revision, item.basis, at],
    queryFn: () => explain(domain, item.assertion, at),
  })
  if (query.isError) return <GraphFailure zh={zh} reload={() => void query.refetch()} />
  const result = query.data
  if (!result) return <p role="status">{zh ? '正在核对出处…' : 'Checking evidence…'}</p>
  return (
    <div className="min-w-0 space-y-3">
      <Title zh={zh} item={result} />
      <PeriodText zh={zh} value={result} />
      <p className="text-sm">
        {result.predicate} · {zh ? '修订' : 'Revision'} {result.revision}
      </p>
      {result.standard && <FactValue zh={zh} value={result.standard} />}
      <h4 className="font-medium">{zh ? '公开出处' : 'Public sources'}</h4>
      <ol className="divide-y">
        {result.evidence.map((source) => (
          <li key={source.id} className="space-y-2 py-3">
            <Location source={source} zh={zh} />
            <button
              type="button"
              className={button}
              disabled={reader.busy || !!reader.pending || !actor}
              onClick={() => void reader.visit({ domain, claim: result, source, at })}
            >
              {zh ? '查看原文位置' : 'Read cited line'}
            </button>
            {reader.current === result.digest &&
              reader.receipt?.support === source.id &&
              reader.receipt.content !== null && (
                <pre className="rounded-lg bg-slate-500/10 p-3 text-sm whitespace-pre-wrap">
                  {reader.receipt.content}
                </pre>
              )}
          </li>
        ))}
      </ol>
    </div>
  )
}

function Browser({
  actor,
  csrfToken,
  zh,
}: {
  actor: string
  csrfToken: string
  zh: boolean
}): React.JSX.Element {
  const reader = useEvidenceReader(actor, csrfToken)
  const [domain, setDomain] = useState('')
  const scope = useQuery({ ...graphOptions, queryKey: ['object', actor, 'areas'], queryFn: areas })
  const area = domain ? scope.data?.find((d) => d.domain === domain) : scope.data?.[0]
  return (
    <div className="mt-3 min-w-0 space-y-4">
      <Receipt zh={zh} reader={reader} />
      {scope.isError ? (
        <GraphFailure zh={zh} reload={() => void scope.refetch()} />
      ) : !scope.data ? (
        <p role="status">{zh ? '正在读取图谱…' : 'Loading graph…'}</p>
      ) : !scope.data.length ? (
        <p>{zh ? '暂无可查看的对象。' : 'No objects available.'}</p>
      ) : (
        <>
          <label className="block max-w-sm">
            {zh ? '对象领域' : 'Object domain'}
            <select
              className={input}
              value={area?.domain ?? ''}
              onChange={(e) => setDomain(e.target.value)}
            >
              {!area && (
                <option value="" disabled>
                  {zh ? '请重新选择领域' : 'Choose a domain'}
                </option>
              )}
              {scope.data.map((d) => (
                <option key={d.domain} value={d.domain}>
                  {d.domain}
                </option>
              ))}
            </select>
          </label>
          {area && (
            <ObjectBrowser
              key={area.domain}
              zh={zh}
              area={area}
              api={graph(actor, area.domain)}
              detail={(s) => (
                <Evidence
                  {...s}
                  key={s.item.assertion}
                  actor={actor}
                  domain={area.domain}
                  zh={zh}
                  reader={reader}
                />
              )}
            />
          )}
        </>
      )}
    </div>
  )
}

export function GraphPanel({ csrfToken }: { csrfToken: string }): React.JSX.Element {
  const current = useContext(MenuOwner)
  const [actor, identify] = useState(current)
  // A session check temporarily locks this part of the library. Keep the
  // selection for the same owner, discard it on an actual account change.
  if (current && current !== actor) identify(current)
  const zh = useLocale() === 'zh-CN'
  const [open, toggle] = useState(false)
  return (
    <section className="min-w-0">
      <button type="button" className={button} aria-expanded={open} onClick={() => toggle(!open)}>
        {zh ? '图谱' : 'Graph'}
      </button>
      {open && actor && (
        <div hidden={current !== actor}>
          <Browser key={actor} actor={actor} csrfToken={csrfToken} zh={zh} />
        </div>
      )}
    </section>
  )
}
