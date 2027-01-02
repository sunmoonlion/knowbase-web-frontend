'use client'

import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { suffix, graphOptions, type FeedbackQueries } from '@/lib/object-queries'
import type { FeedbackReceipt, Reply, Thread, ResponseAction } from '@/contracts/object-feedback'
import { button, input, dateAt, Title, Location, PeriodText } from './object-evidence'
import { GraphFailure } from './object-view'

const actionLabel = {
  report: ['已反馈', 'Reported'],
  accept: ['已受理', 'Accepted'],
  request: ['待补件', 'Details requested'],
  supplement: ['已补充', 'Details provided'],
  resolve: ['已答复', 'Resolved'],
}
const delivery = {
  queued: ['提醒待投递', 'Notice queued'],
  waiting: ['等待首次登录', 'Awaiting first sign-in'],
  received: ['已投站内', 'In inbox'],
  outdated: ['已有新进展', 'Newer update'],
  superseded: ['已由新提醒接续', 'Superseded'],
}
const errorText = {
  storage: ['无法保存操作号，未提交。', 'Unable to save the operation ID. Nothing was sent.'],
  invalid: ['请核对原操作号和说明。', 'Check the original operation ID and message.'],
  unknown: ['反馈办理结果待核，请查原号。', 'Outcome unknown. Check the original ID.'],
  missing: ['尚未查到本人的反馈回执。', 'No matching receipt found.'],
  latest: ['反馈回执已确认，最新进度暂时不可用。', 'Receipt confirmed. Progress unavailable.'],
  closed: ['暂时无法办理，请重新核对权限或出处。', 'Check your access and the current evidence.'],
  conflict: [
    '反馈或出处已变化，请比较后重新确认。',
    'The case or evidence changed. Compare it before confirming again.',
  ],
}

export type FeedbackWork = {
  busy: boolean
  issue?: keyof typeof errorText
  saved?: FeedbackReceipt
  outstanding: string | null
  lookup: (id: string) => Promise<void>
  send: (value: Reply) => Promise<void>
}

type Work = { zh: boolean; work: FeedbackWork }

export function FeedbackResult({
  zh,
  work,
  open,
}: Work & { open: (id: string, domain: string) => void }): React.JSX.Element {
  const { outstanding, saved, issue, busy } = work
  const lang = zh ? 0 : 1
  return (
    <div className="space-y-2 text-sm [overflow-wrap:anywhere]">
      {issue && <p role="alert">{errorText[issue][lang]}</p>}
      {outstanding ? (
        <div>
          <p>
            {zh ? '原操作号' : 'Operation ID'} · {outstanding}
          </p>
          <button
            type="button"
            className={button}
            disabled={busy}
            onClick={() => void work.lookup(outstanding)}
          >
            {zh ? '按原号查反馈' : 'Look up feedback receipt'}
          </button>
        </div>
      ) : (
        <details>
          <summary className="cursor-pointer py-2">
            {zh ? '查本人反馈办理回执' : 'My feedback receipts'}
          </summary>
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(event) => {
              event.preventDefault()
              void work.lookup(String(new FormData(event.currentTarget).get('reference')).trim())
            }}
          >
            <label>
              {zh ? '反馈操作号' : 'Feedback operation ID'}
              <input className={input} required name="reference" maxLength={36} />
            </label>
            <button className={button} disabled={busy}>
              {zh ? '查反馈回执' : 'Check receipt'}
            </button>
          </form>
        </details>
      )}
      {saved && (
        <div className="rounded-lg border p-3">
          <p role="status">
            {actionLabel[saved.action][lang]} · {zh ? '修订' : 'Revision'} {saved.revision} ·{' '}
            {dateAt(saved.recorded, zh)} · {saved.operation}
          </p>
          <button
            type="button"
            className={button}
            onClick={() => open(saved.feedback, saved.domain)}
          >
            {zh ? '查看反馈' : 'View feedback'} · {saved.feedback}
          </button>
        </div>
      )}
    </div>
  )
}

function Respond({
  zh,
  work,
  item,
  staff,
}: Work & { item: Thread; staff: boolean }): React.JSX.Element | null {
  const [choice, choose] = useState<ResponseAction>('resolve')
  const [text, write] = useState('')
  const [approval, confirm] = useState('')
  const action = staff ? (item.action === 'report' ? 'accept' : choice) : 'supplement'
  const permit = approval === item.digest
  if (staff ? item.action === 'request' || item.action === 'resolve' : item.action !== 'request')
    return null
  const canChoose = staff && action !== 'accept'
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault()
        if (!permit || !text.trim() || work.outstanding || work.busy) return
        confirm('')
        void work.send({
          feedback: item.feedback,
          action,
          expected: item.revision,
          digest: item.digest,
          message: text.trim(),
          disclose: true,
        })
      }}
    >
      {canChoose && (
        <label>
          {zh ? '处理方式' : 'Response'}
          <select
            className={input}
            disabled={work.busy || !!work.outstanding}
            value={choice}
            onChange={(e) => {
              choose(e.target.value === 'resolve' ? 'resolve' : 'request')
              confirm('')
            }}
          >
            <option value="resolve">{zh ? '答复并办结' : 'Respond and resolve'}</option>
            <option value="request">{zh ? '请本人补充' : 'Request details'}</option>
          </select>
        </label>
      )}
      <p className="text-sm">
        {staff
          ? zh
            ? '说明仅发给反馈人。更正公共关系请另行复核。'
            : 'Only the reporter will see your response. Review changes to a relation separately.'
          : zh
            ? '只补充本次问题的公开信息。请勿填写私人材料。'
            : 'Include only public information relevant to this report.'}
      </p>
      <label className="block">
        {staff
          ? zh
            ? '答复说明'
            : 'Response to reporter'
          : zh
            ? '补充说明'
            : 'Additional details'}
        <textarea
          className={input}
          rows={3}
          required
          maxLength={1000}
          disabled={work.busy || !!work.outstanding}
          value={text}
          onChange={(e) => {
            write(e.target.value)
            confirm('')
          }}
        />
      </label>
      <label className="block py-2">
        <input
          type="checkbox"
          disabled={work.busy || !!work.outstanding}
          checked={permit}
          onChange={(e) => confirm(e.target.checked ? item.digest : '')}
        />{' '}
        {staff
          ? zh
            ? '已核对答复及接收人范围'
            : 'I checked the response and recipient'
          : zh
            ? '确认只向治理人员提交以上说明'
            : 'Send only this message to the reviewers'}
      </label>
      <button
        className={button}
        disabled={!permit || !text.trim() || !!work.outstanding || work.busy}
      >
        {
          {
            accept: zh ? '确认受理' : 'Accept report',
            resolve: zh ? '确认答复' : 'Confirm response',
            request: zh ? '确认要求补件' : 'Request details',
            supplement: zh ? '提交补充' : 'Send details',
          }[action]
        }
      </button>
    </form>
  )
}

type Panel = Work & {
  api: FeedbackQueries
  selected: string
  select: (id: string) => void
  inspect?: (id: string) => void
  assertion?: string
}
function ThreadPanel({ zh, work, api, selected, select, inspect }: Panel): React.JSX.Element {
  const state = useQuery({
    ...graphOptions,
    queryKey: ['object', api.scope, 'feedback', selected],
    queryFn: () => api.details(selected),
  })
  const item = state.data
  const lang = zh ? 0 : 1
  return (
    <article className="min-w-0 space-y-3 [overflow-wrap:anywhere]">
      <button className={button} type="button" onClick={() => select('')}>
        ← {zh ? '返回反馈列表' : 'Back to feedback'}
      </button>
      {state.isError ? (
        <GraphFailure zh={zh} reload={() => void state.refetch()} />
      ) : !item ? (
        <p role="status">{zh ? '正在核对反馈…' : 'Checking feedback…'}</p>
      ) : (
        <>
          <h4 className="font-medium">
            {zh ? '反馈号' : 'Feedback'} · {selected}
          </h4>
          <p>
            {item.domain} · {zh ? '反馈时的关系修订' : 'Reported revision'} {item.reported} ·{' '}
            {item.assertion}
          </p>
          {!item.current ? (
            <p role="status">
              {zh
                ? '原公开关系当前不可用，仍可核对反馈记录。'
                : 'Original public relation unavailable. The report history remains available.'}
            </p>
          ) : (
            <div className="space-y-2 rounded-lg border p-3">
              {item.changed && (
                <p role="status">
                  {zh
                    ? '原关系或证据已变化。以下为当前可核内容。'
                    : 'The relationship or evidence changed. Current details follow.'}
                </p>
              )}
              <Title item={item.current} zh={zh} />
              <PeriodText zh={zh} value={item.current} />
              <p>
                {zh ? '当前公开修订' : 'Current public revision'} {item.current.revision}
              </p>
              {item.citation ? (
                <Location zh={zh} source={item.citation} />
              ) : (
                <p>{zh ? '原出处已不可用。' : 'Original evidence unavailable.'}</p>
              )}
              {inspect && (
                <button type="button" className={button} onClick={() => inspect(item.assertion)}>
                  {zh ? '核对关系及原文' : 'Review relationship and sources'}
                </button>
              )}
            </div>
          )}
          <ol className="divide-y">
            {item.history.map((h) => (
              <li key={h.revision} className="space-y-1 py-2">
                <p className="text-sm">
                  {h.revision} · {actionLabel[h.action][lang]} · {dateAt(h.recorded, zh)}
                </p>
                <p className="whitespace-pre-wrap">{h.message}</p>
                {h.notice && <p className="text-sm">{delivery[h.notice][lang]}</p>}
              </li>
            ))}
          </ol>
          <Respond key={item.revision} zh={zh} work={work} staff={!!inspect} item={item} />
        </>
      )}
    </article>
  )
}

export function FeedbackList(props: Panel): React.JSX.Element {
  const { zh, api, selected, select, inspect, assertion } = props
  const [all, showAll] = useState(false)
  const [pages, page] = useState<string[]>([])
  const url = suffix({ assertion, open_only: inspect && all ? 'false' : '', cursor: pages.at(-1) })
  const list = useQuery({
    ...graphOptions,
    queryKey: ['object', api.scope, 'reports', url],
    queryFn: () => api.list(url),
    enabled: !selected,
  })
  if (selected) return <ThreadPanel {...props} />
  const next = list.data?.next_cursor
  return (
    <div className="space-y-3">
      {inspect && (
        <label className="block py-2">
          <input
            type="checkbox"
            checked={all}
            onChange={(e) => {
              showAll(e.target.checked)
              page([])
            }}
          />{' '}
          {zh ? '含已办结' : 'Include resolved'}
        </label>
      )}
      {list.isError ? (
        <GraphFailure zh={zh} reload={() => void list.refetch()} />
      ) : !list.data ? (
        <p role="status">{zh ? '正在查询反馈…' : 'Loading feedback…'}</p>
      ) : (
        <>
          {!list.data.items.length && <p>{zh ? '当前没有反馈。' : 'No reports found.'}</p>}
          <ul className="divide-y">
            {list.data.items.map((item) => (
              <li key={item.feedback}>
                <button
                  type="button"
                  className="w-full space-y-1 py-3 text-left [overflow-wrap:anywhere]"
                  onClick={() => select(item.feedback)}
                >
                  <strong>
                    {item.domain} · {item.feedback.slice(0, 8)} ·{' '}
                    {actionLabel[item.action][zh ? 0 : 1]}
                  </strong>
                  <span className="block text-sm">
                    {zh ? '关系' : 'Relation'} {item.assertion.slice(0, 8)} ·{' '}
                    {zh ? '修订' : 'Revision'} {item.reported} · {dateAt(item.updated, zh)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      <div className="flex gap-2">
        {!!pages.length && (
          <button className={button} type="button" onClick={() => page(pages.slice(0, -1))}>
            {zh ? '上一页' : 'Previous'}
          </button>
        )}
        {next && !list.isError && (
          <button className={button} type="button" onClick={() => page([...pages, next])}>
            {zh ? '下一页' : 'Next'}
          </button>
        )}
      </div>
    </div>
  )
}
