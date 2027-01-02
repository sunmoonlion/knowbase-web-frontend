'use client'
import { useState, useContext, useRef } from 'react'
import { useLocale } from 'next-intl'
import { Link } from '@/i18n/navigation'
import { MenuOwner } from '@/components/platform/owner-boundary'
import { button, input, dateAt, PeriodText } from '@/components/common/object-evidence'
import { GraphFailure, Paging, type Selection } from '@/components/common/object-view'
import type { Association, Choice, Sheet } from '@/contracts/personal-objects'
import { suffix } from '@/lib/object-queries'
import { type Focus, useAssociations, useDecision } from '../api/personal-objects'
import { ConnectionEditor } from './connection-editor'
import { AssociationEditor, Name, roles } from './association-editor'

const states = {
  conflict: ['有效期冲突，待核对', 'Overlapping claims. Review required'],
  automatic: ['标识唯一，自动关联', 'Linked by identifier'],
  linked: ['本人已关联', 'Linked by you'],
  pending: ['待核对', 'For review'],
  changed: ['依据已变化，原决定已停用', 'Evidence changed. Decision inactive'],
  removed: ['已解除', 'Unlinked'],
  excluded: ['已排除这一组合', 'Pair excluded'],
}
const actions = {
  connect: ['已确认个人关系', 'Personal relation confirmed'],
  link: ['已关联', 'Linked'],
  create: ['已新建并关联', 'Created and linked'],
  exclude: ['已排除', 'Excluded'],
  defer: ['已暂缓', 'Deferred'],
  unlink: ['已解除', 'Unlinked'],
}
const messages = {
  unknown: ['关联决定结果待核，请查原操作号。', 'Decision pending. Check the original ID.'],
  missing: ['暂未查到本人回执。请保留原号。', 'Receipt unavailable. Keep the original ID.'],
  invalid: ['请核对操作号。', 'Check operation ID.'],
  latest: ['已查到关联回执，最新状态暂时不可用。', 'Receipt found. Latest status unavailable.'],
  closed: ['请重新核对资料、对象和有效期。', 'Check the source, object and period.'],
  conflict: [
    '原证据、对象或修订不符，请对照当前内容重新核对。',
    'Evidence, target or revision changed. Check again.',
  ],
  storage: ['无法保留操作号，尚未提交。', 'Cannot keep the operation ID. Nothing was submitted.'],
}
type Work = ReturnType<typeof useDecision>
function Result({ zh, work }: { zh: boolean; work: Work }): React.JSX.Element {
  const [key, type] = useState('')
  const { saved, issue, outstanding, busy } = work
  return (
    <div className="space-y-2 break-all" aria-live="polite">
      {issue && <p role="alert">{messages[issue][zh ? 0 : 1]}</p>}
      {saved && (
        <p role="status">
          {actions[saved.action][zh ? 0 : 1]} · {zh ? '修订' : 'Revision'} {saved.revision} ·{' '}
          {dateAt(saved.recorded, zh)} · {saved.operation}
        </p>
      )}
      {outstanding ? (
        <p>
          {zh ? '原操作号' : 'Operation ID'} · {outstanding}
        </p>
      ) : null}
      <details open={!!outstanding || undefined}>
        <summary className="min-h-11 cursor-pointer py-2">
          {zh ? '核对关联回执' : 'Check a link receipt'}
        </summary>
        {!outstanding && (
          <label>
            {zh ? '关联操作号' : 'Operation ID'}
            <input className={input} value={key} onChange={(e) => type(e.target.value)} />
          </label>
        )}
        <button
          type="button"
          className={button}
          disabled={busy || !(outstanding || key.trim())}
          onClick={() => void work.lookup(outstanding ?? key.trim())}
        >
          {zh ? '查回关联决定' : 'Look up decision'}
        </button>
      </details>
    </div>
  )
}

const fields: Record<string, [string, string]> = {
  title: ['资料名称', 'Title'],
  issuer: ['来源主体', 'Issuer'],
  subject: ['资料主体', 'Subject'],
  relation: ['智能整理关系候选', 'Suggested relation'],
  entity: ['智能整理候选', 'Suggested by AI'],
}
function Evidence({ row, zh }: { row: Association; zh: boolean }): React.JSX.Element {
  const { clue, sheet, target, term, role, last } = row
  const n = zh ? 0 : 1
  const object = target ?? clue.suggestion
  const span = term ?? clue.term
  const citation = clue.citation
  const edge = row.connection
  return (
    <>
      <header className="flex flex-wrap items-baseline justify-between gap-1">
        <strong>{states[row.state][n]}</strong>
        <span className="text-sm">
          {zh ? '本人修订' : 'Revision'} {row.revision} ·{' '}
          {dateAt(last?.recorded ?? sheet.updated, zh)}
        </span>
      </header>
      <div className="grid [grid-template-columns:repeat(auto-fit,minmax(min(100%,14rem),1fr))] gap-2 rounded-lg bg-slate-500/5 p-3">
        <div className="min-w-0">
          <Link
            className="inline-block min-h-11 py-2 underline"
            href={
              '/library' +
              suffix({
                material: sheet.material,
                version_no: String(sheet.version),
                holding_id: sheet.holding,
              })
            }
          >
            {sheet.title} · {zh ? '第 ' + sheet.version + ' 版' : 'v' + sheet.version}
          </Link>
          <p>
            {fields[clue.field]?.[n] ?? clue.field} ·{' '}
            {citation?.pair
              ? [citation.pair.left, clue.value, citation.pair.right].join(' → ')
              : clue.value}
          </p>
          {(clue.period_start || clue.period_end) && (
            <p>
              {clue.period_start ?? '…'} — {clue.period_end ?? '…'}
            </p>
          )}
          {sheet.disclosed && (
            <p>
              {zh ? '披露日期' : 'Disclosed'} · {sheet.disclosed}
            </p>
          )}
          {citation && (
            <div className="space-y-1">
              <p>
                {zh
                  ? '正文第 ' + citation.edition + ' 版 · 第 ' + citation.line + ' 行'
                  : 'Text v' + citation.edition + ' · Line ' + citation.line}
              </p>
              <blockquote className="border-l-2 pl-3 whitespace-pre-wrap">
                {citation.text}
              </blockquote>
              <details className="text-xs">
                <summary className="min-h-11 cursor-pointer py-2">
                  {zh ? '核对出处' : 'Verify source'}
                </summary>
                <p>
                  {zh ? '读法' : 'Reading'} · {citation.reading}
                </p>
                <p>
                  {zh ? '读取回执' : 'Read receipt'} · {citation.read}
                </p>
                <p>
                  {zh ? '整理作业' : 'Organization run'} · {citation.work}
                </p>
              </details>
              <Link
                className="inline-block min-h-11 py-2 underline"
                href={'/library' + suffix({ organization_work: citation.work })}
              >
                {zh ? '回到整理候选' : 'Return to suggestions'}
              </Link>
            </div>
          )}
          {clue.rule && (
            <p className="text-xs opacity-80">
              {zh ? '规则修订' : 'Rule'} · {clue.rule}
            </p>
          )}
        </div>
        {object && (
          <div className="min-w-0 space-y-1">
            {edge && (
              <>
                <p>{zh ? '起点' : 'From'}</p>
                <Name item={edge.origin} zh={zh} />
                <strong>→ {edge.label} →</strong>
                <p className="text-xs">
                  {zh ? '规则修订' : 'Rule'} · {edge.domain} · {edge.rule}
                </p>
              </>
            )}
            <p>
              {edge
                ? zh
                  ? '终点'
                  : 'To'
                : role
                  ? roles[role][n]
                  : zh
                    ? '候选对象'
                    : 'Candidate object'}
            </p>
            <Name item={object} zh={zh} />
          </div>
        )}
      </div>
      {span && (
        <p>
          {zh ? '关联时段' : 'Association period'} ·{' '}
          <PeriodText zh={zh} value={{ ...span, zone: edge?.zone ?? object?.zone ?? 'UTC' }} />
        </p>
      )}
      {row.reason && (
        <p>
          {zh ? '本人理由' : 'Your reason'} · {row.reason}
        </p>
      )}
      {last && (
        <p className="text-sm">
          {actions[last.action][n]} · {last.operation}
        </p>
      )}
    </>
  )
}

export function PersonalEvidence({
  actor,
  zh,
  item,
  at,
}: Selection & { actor: string; zh: boolean }): React.JSX.Element {
  const view = useAssociations(actor, { identity: item.subject, link: item, at }, false)
  if (view.isError) return <GraphFailure zh={zh} reload={() => void view.refetch()} />
  if (!view.data) return <p role="status">{zh ? '正在核对资料…' : 'Checking materials…'}</p>
  return (
    <article className="min-w-0 space-y-2 break-all">
      <Evidence row={view.data.items[0]} zh={zh} />
    </article>
  )
}

function Explain({ zh, children }: { zh: boolean; children: (reason: string) => React.ReactNode }) {
  const [reason, change] = useState('')
  return (
    <>
      <label className="block">
        {zh ? '核对理由' : 'Reason for decision'}
        <textarea
          required
          rows={2}
          maxLength={500}
          className={input}
          value={reason}
          onChange={(e) => change(e.target.value)}
        />
      </label>
      <fieldset className="min-w-0" disabled={!reason.trim()}>
        {children(reason.trim())}
      </fieldset>
    </>
  )
}

type Props = { csrfToken: string } & Focus
type Context = { actor: string; zh: boolean } & Props
function PersonalList({
  actor,
  zh,
  csrfToken,
  pin,
  proposal,
  identity,
  at,
}: Context): React.JSX.Element {
  const [pending, filter] = useState(!pin && !identity)
  const [pages, page] = useState<string[]>([])
  const [draft, edit] = useState('')
  const [prior, remember] = useState<Pick<Association, 'candidate' | 'revision' | 'digest'>>()
  const view = useAssociations(actor, { pin, proposal, identity, at }, pending, pages.at(-1))
  const work = useDecision(actor, csrfToken)
  const current = view.data?.items.find((r) => r.candidate === prior?.candidate)
  const result = useRef<HTMLDivElement>(null)
  const blocked = !!work.outstanding || work.busy
  async function send(
    sheet: Sheet,
    choice: Choice,
    row?: Association,
    reason?: string,
  ): Promise<void> {
    remember(row && { candidate: row.candidate, digest: row.digest, revision: row.revision })
    await work.send({
      material: sheet.material,
      version: sheet.version,
      candidate: row?.candidate ?? null,
      digest: row?.digest ?? sheet.digest,
      expected: row?.revision ?? 0,
      ...(reason ? { reason } : {}),
      ...choice,
    })
    edit('')
    if (pages.length) page([])
    result.current?.focus()
  }
  function controls(sheet: Sheet, row?: Association, reason?: string): React.JSX.Element | null {
    if (blocked) return null
    const key = row ? row.candidate + row.digest + row.revision : sheet.digest
    if (row?.clue.citation && reason === undefined)
      return (
        <Explain key={key} zh={zh}>
          {(text) => controls(sheet, row, text)}
        </Explain>
      )
    const pair = row?.clue.citation?.pair
    const Editor = pair ? ConnectionEditor : AssociationEditor
    if (draft === key)
      return (
        <Editor
          key={key}
          {...{ zh, actor, row, sheet }}
          send={(choice) => void send(sheet, choice, row, reason)}
          cancel={() => edit('')}
        />
      )
    const linked =
      row?.state === 'linked' || row?.state === 'automatic' || row?.state === 'conflict'
    const changed = row?.state === 'changed'
    return (
      <div className="flex flex-wrap gap-2">
        {!changed && (
          <button type="button" className={button} onClick={() => edit(key)}>
            {pair
              ? linked
                ? zh
                  ? '纠正关系'
                  : 'Correct relation'
                : zh
                  ? '核对关系'
                  : 'Review relation'
              : !row
                ? zh
                  ? '补充关联'
                  : 'Add link'
                : linked
                  ? zh
                    ? '纠正关联'
                    : 'Correct link'
                  : zh
                    ? '核对并关联'
                    : 'Review and link'}
          </button>
        )}
        {(linked || changed) && (
          <button
            type="button"
            className={button}
            onClick={() => void send(sheet, { action: 'unlink' }, row, reason)}
          >
            {pair ? (zh ? '解除关系' : 'Remove relation') : zh ? '解除关联' : 'Unlink'}
          </button>
        )}
        {row?.state === 'pending' && (
          <>
            <button
              type="button"
              className={button}
              onClick={() => void send(sheet, { action: 'exclude' }, row, reason)}
            >
              {zh ? '排除这一组合' : 'Exclude this pair'}
            </button>
            <button
              type="button"
              className={button}
              onClick={() => void send(sheet, { action: 'defer' }, row, reason)}
            >
              {zh ? '暂缓' : 'Defer'}
            </button>
          </>
        )}
      </div>
    )
  }
  return (
    <section className="mt-2 min-w-0 space-y-3 rounded-xl border p-3 break-words">
      <div tabIndex={-1} ref={result} className="scroll-mt-24">
        <Result work={work} zh={zh} />
        {work.issue === 'conflict' && prior && view.isSuccess && (
          <p className="text-sm">
            {zh ? '提交时本人修订' : 'Submitted revision'} {prior.revision} ·{' '}
            {current
              ? (zh ? '当前修订 ' : 'Current revision ') +
                current.revision +
                (current.digest !== prior.digest
                  ? zh
                    ? '，证据已变化'
                    : ', evidence changed'
                  : '')
              : zh
                ? '原候选已不在当前列表'
                : 'Candidate no longer in this list'}
          </p>
        )}
      </div>
      {!pin && !identity && (
        <button
          type="button"
          className={button}
          onClick={() => {
            edit('')
            page([])
            filter(!pending)
          }}
        >
          {pending
            ? zh
              ? '查看全部个人关联'
              : 'All personal links'
            : zh
              ? '只看待核对'
              : 'Only pending'}
        </button>
      )}
      {view.isError ? (
        <GraphFailure
          zh={zh}
          reload={() => {
            page([])
            void view.refetch()
          }}
        />
      ) : !view.data ? (
        <p role="status">{zh ? '正在核对资料…' : 'Checking materials…'}</p>
      ) : (
        <>
          {!view.data.items.length && (
            <p>
              {pending
                ? zh
                  ? '暂无待核对项目。'
                  : 'Nothing to review.'
                : zh
                  ? '暂无个人关联。'
                  : 'No personal links.'}
            </p>
          )}
          {!proposal && view.data.sheet && controls(view.data.sheet)}
          {view.data.items.map((row) => (
            <article key={row.candidate} className="min-w-0 space-y-2 border-t pt-3 break-all">
              <Evidence row={row} zh={zh} />
              {controls(row.sheet, row)}
            </article>
          ))}
          <Paging
            zh={zh}
            pages={pages}
            change={(p) => {
              page(p)
              edit('')
            }}
            next={view.data.next_cursor}
          />
        </>
      )}
    </section>
  )
}

function Progress({
  actor,
  pin,
  zh,
}: {
  actor: string
  pin: NonNullable<Focus['pin']>
  zh: boolean
}): React.JSX.Element {
  const view = useAssociations(actor, { pin }, false)
  if (view.isError)
    return (
      <span role="alert">{zh ? '当前关联进度不可用。' : 'Current link status unavailable.'}</span>
    )
  if (!view.data)
    return <span role="status">{zh ? '正在核对本版关联…' : 'Checking this version…'}</span>
  const { items, next_cursor, sheet } = view.data
  const latest = items.reduce(
    (time, row) => (row.last && row.last.recorded > time ? row.last.recorded : time),
    sheet?.updated ?? '',
  )
  const status = items.some(
    (row) => row.state === 'pending' || row.state === 'changed' || row.state === 'conflict',
  )
    ? zh
      ? '待核对'
      : 'Review pending'
    : next_cursor
      ? zh
        ? '多项关联，请展开查看'
        : 'See links for details'
      : items.some((row) => row.target)
        ? zh
          ? '已关联'
          : 'Linked'
        : zh
          ? '可补充'
          : 'Add a link'
  return (
    <span className="text-sm">
      {zh ? '图谱关联' : 'Graph'} · {status}
      {latest && ' · ' + dateAt(latest, zh)}
    </span>
  )
}

export function PersonalLinks(props: Props): React.JSX.Element | null {
  const actor = useContext(MenuOwner)
  const zh = useLocale() === 'zh-CN'
  const [open, toggle] = useState(false)
  if (!actor) return null
  const text = props.proposal?.pair
    ? zh
      ? '核对图谱关系'
      : 'Review graph relation'
    : props.proposal
      ? zh
        ? '核对图谱对象'
        : 'Review graph object'
      : props.pin
        ? zh
          ? '资料关联'
          : 'Material links'
        : props.identity
          ? zh
            ? '我的相关资料'
            : 'My related materials'
          : zh
            ? '本人待核对'
            : 'For my review'
  return (
    <div className="min-w-0">
      <button className={button} type="button" aria-expanded={open} onClick={() => toggle(!open)}>
        {text}
      </button>
      {!open && props.pin && !props.proposal && (
        <div>
          <Progress actor={actor} zh={zh} pin={props.pin} />
        </div>
      )}
      {open && (
        <PersonalList
          key={[
            actor,
            props.identity,
            props.at,
            props.pin?.material,
            props.pin?.version,
            props.proposal?.work,
            props.proposal?.position,
          ].join('/')}
          {...props}
          actor={actor}
          zh={zh}
        />
      )}
    </div>
  )
}
