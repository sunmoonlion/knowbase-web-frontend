'use client'

import { useTranslations } from 'next-intl'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { Entry, ReadingPage, ReadingPin, ReadWindow } from '@/contracts/library'
import { useReadingPage, useRenditions } from '../api/library'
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

export function VersionReader(props: Props) {
  const t = useTranslations('library.reader')
  const [open, setOpen] = useState(false)
  return (
    <section className="min-w-0 space-y-3">
      <Button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? t('close') : t('open')}
      </Button>
      {open && <ChooseReading {...props} />}
    </section>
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
  const variants = new Map<string, ReadingPin>()
  if (all.isSuccess)
    for (const { status, kind, sha256, rendition_no } of all.data) {
      if (status === 'ready' && sha256 && (kind === 'pages' || kind === 'text'))
        variants.set([kind, rendition_no, sha256].join('-'), { kind, sha256, rendition_no })
    }
  const pin = variants.get(choice)
  return (
    <>
      {variants.size > 0 && (
        <label className="block text-sm">
          {t('method')}
          <select className={select} value={choice} onChange={(e) => setChoice(e.target.value)}>
            {raw ? (
              <option value="raw">{t('sourceFile')}</option>
            ) : (
              <option value="">{t('choose')}</option>
            )}
            {[...variants].map(([key, v]) => (
              <option key={key} value={key}>
                {names(v.kind)} · v{v.rendition_no}
              </option>
            ))}
          </select>
        </label>
      )}
      {all.isError && (
        <p role="status">
          {t('failed')}{' '}
          <Button type="button" variant="outline" onClick={() => void all.refetch()}>
            {t('reload')}
          </Button>
        </p>
      )}
      {(raw && choice === 'raw') || pin ? (
        <Reader key={choice} {...props} pin={pin} />
      ) : all.isPending ? (
        <p>{t('checking')}</p>
      ) : !variants.size || choice ? (
        <p>{t('unavailable')}</p>
      ) : null}
    </>
  )
}

function Reader({ entry, holding, csrfToken, pin }: Props & { pin?: ReadingPin }) {
  const t = useTranslations('library.reader')
  const [query, setQuery] = useState(start)
  const [term, setTerm] = useState('')
  const [field, setField] = useState<number | null>(null)
  const [chart, setChart] = useState<number | null>(null)
  const result = useReadingPage(
    entry,
    holding,
    pin ? { ...query, rendition: pin } : query,
    csrfToken,
  )
  if (result.isFetching || result.isPending) return <p role="status">{t('checking')}</p>
  if (result.isError)
    return (
      <div className="space-y-2">
        <ErrorNote error={result.error} />
        <Button type="button" variant="outline" onClick={() => void result.refetch()}>
          {t('reload')}
        </Button>
      </div>
    )
  const page = result.data
  const labels = page.columns.map((c, i) => t('column', { n: i + 1, name: c.trim() || '—' }))
  const options = labels.map((label, i) => (
    <option key={i} value={i}>
      {label}
    </option>
  ))
  const update = (change: Partial<ReadWindow>) => setQuery({ ...query, offset: 0, ...change })
  const last = query.offset + page.rows.length
  return (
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
          start: last ? query.offset + 1 : 0,
          end: last,
        })}
      </p>
      {query.term && (
        <p className="break-all">
          {query.field === null ? t('all') : labels[query.field]} · {query.term}
        </p>
      )}
      {page.kind !== 'table' ? (
        <ol>
          {page.rows.map((row) => (
            <li
              key={row.number}
              value={row.number}
              className={
                page.kind === 'pages'
                  ? 'border-b py-3 whitespace-pre-wrap'
                  : 'list-inside list-decimal whitespace-pre-wrap'
              }
            >
              {page.kind === 'pages' ? t('page', { page: row.number }) : null}
              {row.values[0] || (page.kind === 'pages' ? t('blankPage') : null)}
            </li>
          ))}
        </ol>
      ) : (
        <Grid key={JSON.stringify([query, chart])} page={page} labels={labels} chart={chart} />
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          disabled={!query.offset}
          onClick={() => update({ offset: query.offset - query.limit })}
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
}

function numeric(raw: string | null) {
  const value = raw?.trim()
  if (!value || !/^[-+]?(?:[0-9]+(?:[.][0-9]*)?|[.][0-9]+)$/.test(value)) return null
  const n = Number(value)
  return Number.isFinite(n) && (n !== 0 || !/[1-9]/.test(value)) ? n : null
}

function Grid({
  page,
  labels,
  chart,
}: {
  page: ReadingPage
  labels: string[]
  chart: number | null
}) {
  const t = useTranslations('library.reader')
  const [selected, setSelected] = useState<{
    number: number
    field: number
    value: string | null
  } | null>(null)
  const name = (v: string | null) => (v === null ? t('uncomputed') : v.trim() ? v : t('empty'))
  const bars = page.rows.map((row) => numeric(chart === null ? null : row.values[chart]))
  const max = Math.max(...bars.map((n) => Math.abs(n ?? 0)))
  const cell = (row: ReadingPage['rows'][number], i: number) => (
    <button
      type="button"
      className="min-h-10 min-w-10 px-1 underline underline-offset-4"
      onClick={() => setSelected({ number: row.number, field: i, value: row.values[i] })}
    >
      {name(row.values[i])}
    </button>
  )
  return (
    <>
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
                <tr className="border-t" key={row.number}>
                  <th scope="row">{row.number}</th>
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
            const width = (n !== null && max ? Math.abs(n) / max : 0) * 50
            return (
              <div
                key={row.number}
                className="grid grid-cols-[3rem_1fr_30%] items-center gap-1 border-t break-all"
              >
                <span>{row.number}</span>
                {n === null ? (
                  <span>{t('skip')}</span>
                ) : (
                  <div aria-hidden className="bg-muted relative h-5 rounded">
                    <span className="absolute left-1/2 h-full border-l border-current" />
                    <span
                      className="bg-primary absolute h-full"
                      style={{ left: (n < 0 ? 50 - width : 50) + '%', width: width + '%' }}
                    />
                  </div>
                )}
                {cell(row, chart)}
              </div>
            )
          })}
        </figure>
      )}
    </>
  )
}
