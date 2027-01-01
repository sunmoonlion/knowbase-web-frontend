'use client'

import { useTranslations } from 'next-intl'
import { useContext, useState, useRef, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ReadingContents } from './reading-contents'
import { TableReader } from './table-reader'
import { numeric, ValueBar } from './value-bar'
import type {
  Entry,
  TablePin,
  ReadingMark,
  ReadingPage,
  ReadingPin,
  ReadWindow,
} from '@/contracts/library'
import { errorCode, useMarks, useReadingPage, useRenditions } from '../api/library'
import { Controls, MarkEditor, MarkList, sameReading, useNote } from './reading-marks'
import { ErrorNote } from './error-note'

type Props = { entry: Entry; holding: string | null; csrfToken: string }
const start: ReadWindow = {
  sheet: 0,
  term: '',
  field: null,
  sort: null,
  descending: false,
  offset: 0,
  limit: 20,
}
const select = 'block h-10 max-w-full rounded-lg border px-2 bg-background text-sm'

export function VersionReader({ children, ...props }: Props & { children: ReactNode }) {
  const t = useTranslations('library.reader')
  const control = useContext(Controls)!
  const [open, setOpen] = useState(false)
  const [info, toggle] = useState(false)
  const reading = open && !control.denied
  const top = useRef<HTMLDivElement>(null)
  return (
    <div data-reader-open={reading || undefined} className="min-w-0 space-y-3">
      <div ref={top} className="flex scroll-mt-44 flex-wrap items-center gap-2 lg:scroll-mt-24">
        <Button
          type="button"
          aria-expanded={reading}
          onClick={() => {
            setOpen(!reading)
            toggle(!!window.matchMedia?.('(min-width: 1280px)').matches)
            control.clear()
            requestAnimationFrame(() => top.current?.scrollIntoView?.({ block: 'start' }))
          }}
        >
          {reading ? t('close') : t('open')}
        </Button>
        {reading && (
          <Button
            type="button"
            variant="outline"
            aria-expanded={info}
            onPointerDown={(e) => e.preventDefault()}
            onClick={() => toggle(!info)}
          >
            {t('info')}
          </Button>
        )}
      </div>
      <div className={reading ? 'flex min-w-0 flex-col-reverse gap-4 xl:flex-row' : ''}>
        {reading && (
          <section className="min-w-0 flex-1 space-y-3">
            <ChooseReading {...props} />
          </section>
        )}
        <section
          aria-label={t('info')}
          hidden={reading && !info}
          className={
            reading
              ? 'min-w-0 space-y-4 break-words xl:w-72 xl:shrink-0 xl:border-l xl:pl-4'
              : 'space-y-4'
          }
        >
          {children}
        </section>
      </div>
    </div>
  )
}

function ChooseReading(props: Props) {
  const t = useTranslations('library.reader')
  const names = useTranslations('library.readings')
  const { entry, holding } = props
  const all = useRenditions(entry.material.material_id, entry.version.version_no, holding)
  const type = entry.version.media_type.split(';')[0]
  const raw =
    type.startsWith('text/') ||
    type === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  const [choice, setChoice] = useState(raw ? 'raw' : '')
  const variants = new Map<string, ReadingPin | TablePin>()
  const selected = new Map<string, string>()
  if (all.isSuccess)
    for (const { current, status, kind, sha256, rendition_no } of all.data) {
      if (
        status === 'ready' &&
        sha256 &&
        (kind === 'pages' || kind === 'text' || kind === 'table')
      ) {
        const key = [kind, rendition_no, sha256].join('-')
        variants.set(key, { kind, sha256, rendition_no })
        if (current) selected.set(kind, key)
      }
    }
  const list = useMarks(entry.material.material_id, entry.version.version_no)
  const m = useTranslations('library.marks')
  const [focus, setFocus] = useState<ReadingMark>()
  const [jump, setJump] = useState(0)
  const pin = variants.get(choice)
  function designation(kind: string, key: string) {
    const current = selected.get(kind)
    return current === key ? t('selected') : current ? t('history') : t('unsettled')
  }
  const stale =
    focus &&
    (focus.sha256 !== entry.version.sha256 || pin?.kind === 'table' || !sameReading(focus, pin))
  function locate(mark: ReadingMark) {
    const r = mark.rendition
    setFocus(mark)
    setJump((v) => v + 1)
    setChoice(r ? [r.kind, r.rendition_no, r.sha256].join('-') : 'raw')
  }
  return (
    <>
      {list.isSuccess && <MarkList marks={list.data} go={locate} />}
      {list.isError && (
        <Button type="button" variant="outline" onClick={() => void list.refetch()}>
          {m('retry')}
        </Button>
      )}
      {variants.size > 0 && (
        <label className="block text-sm">
          {t('method')}
          <select
            className={select}
            value={choice}
            onChange={(e) => {
              setFocus(undefined)
              setChoice(e.target.value)
            }}
          >
            {raw ? (
              <option value="raw">{t('sourceFile')}</option>
            ) : (
              <option value="">{t('choose')}</option>
            )}
            {[...variants].map(([key, v]) => (
              <option key={key} value={key}>
                {names(v.kind)} · v{v.rendition_no} · {designation(v.kind, key)}
              </option>
            ))}
          </select>
        </label>
      )}
      {pin && selected.get(pin.kind) !== choice && (
        <p role="status" className="text-muted-foreground text-sm">
          {selected.has(pin.kind) ? t('preserve') : t('unresolved')}
        </p>
      )}
      {all.isError && (
        <p role="status">
          {t('failed')}{' '}
          <Button type="button" variant="outline" onClick={() => void all.refetch()}>
            {t('reload')}
          </Button>
        </p>
      )}
      {stale ? (
        <p role="alert">{m('stale')}</p>
      ) : pin?.kind === 'table' ? (
        <TableReader key={choice} entry={entry} pin={pin} csrfToken={props.csrfToken} />
      ) : (raw && choice === 'raw') || pin ? (
        <Reader
          key={choice + jump}
          {...props}
          pin={pin}
          focus={focus}
          marks={list.isSuccess ? list.data : undefined}
        />
      ) : all.isPending ? (
        <p>{t('checking')}</p>
      ) : !variants.size || choice ? (
        <p>{t('unavailable')}</p>
      ) : null}
    </>
  )
}

function Reader({
  entry,
  holding,
  csrfToken,
  pin,
  focus,
  marks,
}: Props & { pin?: ReadingPin; focus?: ReadingMark; marks?: ReadingMark[] }) {
  const t = useTranslations('library.reader')
  const [located, setLocated] = useState<number>()
  const [query, changeWindow] = useState<ReadWindow>(
    focus ? { ...start, sheet: focus.sheet, seek: focus.number } : start,
  )
  const editor = useNote(focus)
  function setQuery(next: ReadWindow) {
    setLocated(undefined)
    editor[1](null)
    changeWindow(next)
  }
  const container = useRef<HTMLDivElement>(null)
  const labelsForMarks = useTranslations('library.marks')
  const [term, setTerm] = useState('')
  const [field, setField] = useState<number | null>(null)
  const [chart, setChart] = useState<number | null>(null)
  const result = useReadingPage(
    entry,
    holding,
    pin ? { ...query, rendition: pin } : query,
    csrfToken,
  )
  const receipt = query.search_id && (
    <div className="space-y-2 text-sm break-all">
      <p>{t('numberOfSearch', { id: query.search_id })}</p>
      {result.isError && result.data && (
        <p>
          {t('previousResult', { version: result.data.version_no, count: result.data.rows.length })}
        </p>
      )}
      {errorCode(result.error) !== 'index_unavailable' && (
        <Button type="button" variant="outline" onClick={() => void result.refetch()}>
          {t('recall')}
        </Button>
      )}
    </div>
  )
  if (result.isFetching || result.isPending) return <p role="status">{t('checking')}</p>
  if (result.isError)
    return (
      <div className="space-y-2">
        <ErrorNote error={result.error} />
        {query.search_id && (
          <>
            {receipt}
            <Button
              type="button"
              onClick={() => {
                setTerm('')
                setQuery(start)
              }}
            >
              {t('direct')}
            </Button>
          </>
        )}
        {query.seek && (
          <Button type="button" onClick={() => setQuery(start)}>
            {labelsForMarks('stale')}
          </Button>
        )}
        {!query.search_id && (
          <Button type="button" variant="outline" onClick={() => void result.refetch()}>
            {t('reload')}
          </Button>
        )}
      </div>
    )
  const page = result.data
  const labels = page.columns.map((c, i) => t('column', { n: i + 1, name: c.trim() || '—' }))
  const options = labels.map((label, i) => (
    <option key={i} value={i}>
      {label}
    </option>
  ))
  const update = (change: Partial<ReadWindow>) => {
    const next = { ...query, seek: undefined, offset: 0, ...change }
    setQuery({
      ...next,
      search_id: next.term && page.kind !== 'table' ? crypto.randomUUID() : undefined,
    })
  }
  const last = page.offset + page.rows.length
  const active = located ?? query.seek
  const ranges =
    marks?.filter(
      (row) =>
        row.kind === 'highlight' &&
        row.sheet === query.sheet &&
        row.sha256 === page.sha256 &&
        sameReading(row, pin),
    ) ?? []
  const body = (
    <div className="min-w-0 space-y-3 rounded-lg border p-3 text-sm break-words">
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          update({ term: term.trim(), field })
        }}
      >
        {page.sheets.length > 1 && (
          <label className="max-w-full">
            {t('sheet')}
            <select
              className={select}
              value={query.sheet}
              onChange={(e) => {
                setTerm('')
                setField(null)
                setChart(null)
                setQuery({ ...start, sheet: Number(e.target.value) })
              }}
            >
              {page.sheets.map((name, i) => (
                <option key={i} value={i}>
                  {i + 1} · {name}
                </option>
              ))}
            </select>
          </label>
        )}
        {labels.length > 0 && (
          <label className="max-w-full">
            {t('field')}
            <select
              className={select}
              value={field ?? ''}
              onChange={(e) => setField(e.target.value === '' ? null : Number(e.target.value))}
            >
              <option value="">{t('all')}</option>
              {options}
            </select>
          </label>
        )}
        <label className="min-w-0 flex-1 basis-36">
          {t('find')}
          <Input value={term} maxLength={128} onChange={(e) => setTerm(e.target.value)} />
        </label>
        <Button type="submit">{t('submit')}</Button>
        {(query.term || term) && (
          <Button
            variant="outline"
            type="button"
            onClick={() => {
              setTerm('')
              setField(null)
              update({ term: '', field: null })
            }}
          >
            {t('reset')}
          </Button>
        )}
      </form>
      {labels.length > 0 && (
        <div className="flex flex-wrap items-end gap-2">
          <label className="max-w-full">
            {t('sort')}
            <select
              className={select}
              value={query.sort ?? ''}
              onChange={(e) =>
                update({ sort: e.target.value === '' ? null : Number(e.target.value) })
              }
            >
              <option value="">{t('number')}</option>
              {options}
            </select>
          </label>
          <Button
            type="button"
            variant="outline"
            onClick={() => update({ descending: !query.descending })}
          >
            {query.descending ? t('desc') : t('asc')}
          </Button>
          <label className="max-w-full">
            {t('show')}
            <select
              className={select}
              value={chart ?? ''}
              onChange={(e) => setChart(e.target.value === '' ? null : Number(e.target.value))}
            >
              <option value="">{t('table')}</option>
              {labels.map((label, i) => (
                <option key={i} value={i}>
                  {t('plot', { label })}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      <p role="status">
        {t(page.kind === 'pages' ? 'pageRange' : 'range', {
          version: page.version_no,
          scanned: page.scanned,
          count: page.total,
          start: last ? page.offset + 1 : 0,
          end: last,
        })}
      </p>
      {receipt}
      {query.term && (
        <p className="break-all">
          {query.field === null ? t('all') : labels[query.field]} · {query.term}
        </p>
      )}
      <div ref={container}>
        {page.kind !== 'table' ? (
          <ol>
            {page.rows.map((row) => (
              <li
                key={row.number}
                value={row.number}
                tabIndex={-1}
                data-original={row.number}
                aria-current={active === row.number || undefined}
                ref={(el) => {
                  if (el && query.seek === row.number && !located)
                    el.scrollIntoView?.({ block: 'nearest' })
                }}
                className={
                  page.kind === 'pages'
                    ? 'aria-current:bg-muted border-b py-3 whitespace-pre-wrap'
                    : 'aria-current:bg-muted list-inside list-decimal whitespace-pre-wrap'
                }
              >
                {page.kind === 'pages' ? t('page', { page: row.number }) : null}
                {row.values[0] ? (
                  <span data-reading-number={row.number}>
                    {markedText(row.values[0], row.number, ranges)}
                  </span>
                ) : page.kind === 'pages' ? (
                  t('blankPage')
                ) : null}
              </li>
            ))}
          </ol>
        ) : (
          <Grid
            key={JSON.stringify([query, chart])}
            page={page}
            labels={labels}
            chart={chart}
            seek={active}
            locate={setLocated}
          />
        )}
      </div>
      {marks && (
        <MarkEditor
          key={JSON.stringify(query)}
          page={page}
          marks={marks}
          number={active ?? page.rows[0]?.number}
          setNumber={setLocated}
          editor={editor}
          container={container}
        />
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          disabled={!page.offset}
          onClick={() => update({ offset: page.offset - query.limit })}
        >
          {t('prev')}
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={last >= page.total}
          onClick={() => update({ offset: last })}
        >
          {t('next')}
        </Button>
      </div>
    </div>
  )
  return (
    <ReadingContents
      page={page}
      go={(n, local) => {
        if (local) {
          setLocated(n)
          return
        }
        setTerm('')
        setField(null)
        setChart(null)
        setQuery({ ...start, sheet: query.sheet, seek: n })
      }}
    >
      {body}{' '}
    </ReadingContents>
  )
}

function markedText(value: string, number: number, ranges: ReadingMark[]) {
  const selected = ranges.filter((m) => m.number === number).sort((a, b) => a.start! - b.start!)
  if (!selected.length) return value
  const text = Array.from(value)
  const parts = []
  let pos = 0
  for (const m of selected) {
    if (m.end! <= pos || m.end! > text.length) continue
    if (pos < m.start!) parts.push(text.slice(pos, m.start!).join(''))
    parts.push(<mark key={m.mark_id}>{text.slice(Math.max(pos, m.start!), m.end!).join('')}</mark>)
    pos = m.end!
  }
  return [...parts, text.slice(pos).join('')]
}

function Grid({
  page,
  labels,
  chart,
  seek,
  locate,
}: {
  locate: (number: number) => void
  seek?: number
  page: ReadingPage
  labels: string[]
  chart: number | null
}) {
  const t = useTranslations('library.reader')
  const [field, setField] = useState<{ number: number; column: number }>()
  const row = page.rows.find((r) => r.number === seek)
  const selected =
    field && row && field.number === row.number
      ? { number: row.number, field: field.column, value: row.values[field.column] }
      : null
  const name = (v: string | null) => (v === null ? t('uncomputed') : v.trim() ? v : t('empty'))
  const bars = page.rows.map((row) => numeric(chart === null ? null : row.values[chart]))
  const max = Math.max(...bars.map((n) => Math.abs(n ?? 0)))
  const cell = (row: ReadingPage['rows'][number], i: number) => (
    <button
      type="button"
      className="min-h-10 min-w-10 px-1 underline underline-offset-4"
      onClick={() => {
        locate(row.number)
        setField({ number: row.number, column: i })
      }}
    >
      {name(row.values[i])}
    </button>
  )
  return (
    <>
      {page.members === 'pending' && (
        <p className="text-muted-foreground text-sm">{t('pendingMembers')}</p>
      )}
      {page.members && page.members !== 'pending' && (
        <details className="space-y-1 text-sm wrap-anywhere">
          <summary className="min-h-10 cursor-pointer py-2">
            {t('members', {
              kind: page.members.label,
              total: page.members.total,
              empty: page.members.empty,
              omitted: page.members.omitted,
            })}
          </summary>
          <p>{t('observedRange', { first: page.members.first, last: page.members.last })}</p>
          <p>
            {t('identityRule', { rule: page.members.kind, policy: page.members.policy })} · SHA-256{' '}
            {page.members.digest}
          </p>
        </details>
      )}
      {row?.member && (
        <section className="space-y-1 rounded-md border p-3 text-sm wrap-anywhere">
          <p>{t('fact', { n: row.number, id: row.member.fact })}</p>
          <p>{t('evidence', { at: row.member.observed_at, id: row.member.id })}</p>
          {row.member.corrected && <p>{t('corrected')}</p>}
          {row.member.empty && <p>{t('emptyObservation')}</p>}
        </section>
      )}
      {selected && (
        <div role="status" className="bg-muted space-y-1 rounded-md p-3 break-all">
          <p>
            {t('source', {
              version: page.version_no,
              sheet: page.sheets[page.sheet] || 'CSV',
              row: selected.number,
              column: labels[selected.field],
            })}
          </p>
          <p className="whitespace-pre-wrap">{t('raw', { value: name(selected.value) })}</p>
        </div>
      )}
      {chart === null ? (
        <div className="max-w-full overflow-x-auto" tabIndex={0}>
          <table className="w-full text-left">
            <thead>
              <tr>
                <th scope="col">{t('number')}</th>
                {labels.map((name, i) => (
                  <th className="min-w-24 break-all" key={i} scope="col">
                    {name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {page.rows.map((row) => (
                <tr
                  tabIndex={-1}
                  data-original={row.number}
                  aria-current={row.number === seek || undefined}
                  ref={(el) => {
                    if (el && row.number === seek) el.scrollIntoView?.({ block: 'nearest' })
                  }}
                  className="aria-current:bg-muted border-t"
                  key={row.number}
                >
                  <th scope="row">
                    <button
                      type="button"
                      className="min-h-10 min-w-10 underline"
                      aria-label={t('chooseRow', { n: row.number })}
                      onClick={() => {
                        setField(undefined)
                        locate(row.number)
                      }}
                    >
                      {row.number}
                    </button>
                  </th>
                  {row.values.map((_, i) => (
                    <td className="max-w-64 break-all whitespace-pre-wrap" key={i}>
                      {cell(row, i)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <figure>
          <figcaption className="break-all">{t('units', { label: labels[chart] })}</figcaption>
          {page.rows.map((row, i) => {
            const n = bars[i]
            return (
              <div
                key={row.number}
                className="grid grid-cols-[3rem_1fr_30%] items-center gap-1 border-t break-all"
              >
                <span>{row.number}</span>
                {n === null ? <span>{t('skip')}</span> : <ValueBar n={n} max={max} />}
                {cell(row, chart)}
              </div>
            )
          })}
        </figure>
      )}
    </>
  )
}
