'use client'

import { useTranslations } from 'next-intl'
import { useState, useRef, useEffect } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { Entry, TablePin, TableRow, TableWindow } from '@/contracts/library'
import { usePersonalTable } from '../api/library'
import { ReadingAction } from './reading-reference'
import { ErrorNote } from './error-note'
import { numeric, ValueBar } from './value-bar'

type Props = { entry: Entry; pin: TablePin; csrfToken: string }
const initial: TableWindow = {
  layer: 'standard',
  field: '',
  order: 'number',
  period_from: null,
  period_to: null,
  source_of: null,
  cursor: null,
  descending: false,
}
const select = 'h-9 rounded-lg border bg-background px-2'

export function TableReader({ entry, pin, csrfToken }: Props) {
  const t = useTranslations('library.facts')
  const r = useTranslations('library.reader')
  const [filter, setFilter] = useState(initial)
  const [draft, edit] = useState(initial)
  const [plot, showPlot] = useState(false)
  const [history, turn] = useState<string[]>([])
  const [source, trace] = useState<string | null>(null)
  const [backlog, turnTrace] = useState<string[]>([])
  const [selected, selectRow] = useState<string | null>(null)
  const stack = source ? backlog : history
  const paginate = source ? turnTrace : turn
  const query = {
    ...(source ? { ...initial, layer: 'raw' as const, source_of: source } : filter),
    cursor: stack.at(-1) ?? null,
  }
  const result = usePersonalTable(entry, pin, query, csrfToken, stack.length)
  const page = result.isSuccess && !result.isFetching ? result.data : null
  const current = page?.rows.find((row) => row.id === selected)
  const panel = useRef<HTMLDivElement>(null)
  const detail = useRef<HTMLDivElement>(null)
  const anchor = useRef<string | null>(null)
  useEffect(() => {
    if (page && anchor.current !== null) {
      const target =
        anchor.current === 'detail'
          ? detail.current
          : anchor.current
            ? panel.current?.querySelector<HTMLButtonElement>(
                '[data-position="' + anchor.current + '"]',
              )
            : panel.current
      target?.focus({ preventScroll: true })
      target?.scrollIntoView?.({ block: 'center' })
      anchor.current = null
    }
  }, [page, selected])
  const plottable = (row: TableRow): boolean =>
    row.unit_verified && row.meaning?.available !== false
  function period(row: TableRow) {
    return (
      [row.period_end, ...[row.duration, row.consolidation].map((k) => (k && t.has(k) ? t(k) : k))]
        .filter(Boolean)
        .join(' · ') || '—'
    )
  }
  const unit = (row: TableRow) =>
    [
      row.currency === 'XXX' ? t('unverifiedCurrency') : row.currency,
      row.unit ?? t('unknown'),
    ].join(' · ')
  const amount = (row: TableRow) =>
    row.value === null ? t('missing') : row.value.replace(/(\.\d*?[1-9])0+$|\.0+$/, '$1')
  function apply(value: TableWindow) {
    edit(value)
    setFilter(value)
    turn([])
    selectRow(null)
  }
  function location(row: TableRow) {
    return (
      [
        row.statement_label,
        row.sheet,
        row.cell,
        row.page !== null ? t('page', { n: row.page }) : null,
        row.row_no !== null ? t('line', { n: row.row_no }) : null,
      ]
        .filter(Boolean)
        .join(' · ') || t('unknownPlace')
    )
  }
  function choose(row: TableRow) {
    return (
      <button
        type="button"
        data-position={row.id}
        className="min-h-10 px-1 text-left underline"
        aria-pressed={current?.id === row.id}
        onClick={() => {
          if (current?.id === row.id) detail.current?.focus()
          else {
            anchor.current = 'detail'
            selectRow(row.id)
          }
        }}
      >
        {amount(row)} <span className="block text-xs">{r('viewEvidence')}</span>
      </button>
    )
  }
  return (
    <div ref={panel} tabIndex={-1} className="min-w-0 space-y-3 text-sm [overflow-wrap:anywhere]">
      {source ? (
        <div>
          <p>{t('origin')}</p>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              anchor.current = source
              selectRow(source)
              trace(null)
              turnTrace([])
            }}
          >
            {t('back')}
          </Button>
        </div>
      ) : (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            apply({ ...draft, field: draft.field.trim() })
          }}
        >
          <select
            aria-label={t('layer')}
            value={draft.layer}
            className={select}
            onChange={(e) =>
              apply({ ...initial, layer: e.target.value === 'raw' ? 'raw' : 'standard' })
            }
          >
            <option value="standard">{t('standard')}</option>
            <option value="raw">{t('raw')}</option>
          </select>
          <Input
            className="w-44"
            aria-label={t('field')}
            placeholder={t('field')}
            maxLength={200}
            value={draft.field}
            onChange={(e) => edit({ ...draft, field: e.target.value })}
          />
          {(['period_from', 'period_to'] as const).map((key) => (
            <label key={key} className="min-w-0">
              {t(key)}
              <Input
                type="date"
                value={draft[key] ?? ''}
                min={key === 'period_to' ? (draft.period_from ?? undefined) : undefined}
                onChange={(e) => edit({ ...draft, [key]: e.target.value || null })}
              />
            </label>
          ))}
          <select
            className={select}
            aria-label={r('sort')}
            value={draft.order}
            onChange={(e) => edit({ ...draft, order: e.target.value as TableWindow['order'] })}
          >
            {(['number', 'period', 'field', 'value'] as const).map((o) => (
              <option key={o} value={o}>
                {t(o)}
              </option>
            ))}
          </select>
          <label>
            <input
              type="checkbox"
              checked={draft.descending}
              onChange={(e) => edit({ ...draft, descending: e.target.checked })}
            />{' '}
            {r('desc')}
          </label>
          <Button type="submit">{r('submit')}</Button>
          <Button
            type="button"
            variant="ghost"
            onClick={() => apply({ ...initial, layer: filter.layer })}
          >
            {r('reset')}
          </Button>
        </form>
      )}
      {!page ? (
        result.isError ? (
          <>
            <ErrorNote error={result.error} />
            <Button type="button" onClick={() => void result.refetch()}>
              {r('reload')}
            </Button>
          </>
        ) : (
          <p role="status">{r('checking')}</p>
        )
      ) : (
        <>
          <p>
            {t(page.layer)} ·{' '}
            {r('range', {
              version: page.version_no,
              scanned: page.scanned,
              count: page.total,
              start: page.total ? page.offset + 1 : 0,
              end: page.offset + page.rows.length,
            })}
          </p>
          <p>{t('revision', { v: pin.rendition_no, processor: page.processor_version })}</p>
          {page.quality_passed !== true && (
            <p role="status">{t(page.quality_passed === false ? 'failed' : 'unverified')}</p>
          )}
          {page.checks.length > 0 && (
            <details className="rounded-md border px-3 text-sm wrap-anywhere">
              <summary className="cursor-pointer py-3">{t('checks.title')}</summary>
              {page.checks.map((c) => (
                <div
                  key={[c.check, c.period_end, c.consolidation].join('/')}
                  className="space-y-1 border-t py-2"
                >
                  <p>
                    {c.period_end} · {t(c.consolidation)} · {t(`checks.${c.check}`)}
                  </p>
                  <p>
                    {t(
                      c.passed === null
                        ? 'checks.incomplete'
                        : c.passed
                          ? 'checks.passed'
                          : 'checks.failed',
                    )}
                    {c.diff !== null && ' · ' + t('checks.difference', { value: c.diff })}
                  </p>
                  {c.missing.length > 0 && (
                    <p>{t('checks.absent', { fields: c.missing.join(' / ') })}</p>
                  )}
                  {c.issues.map((issue) => (
                    <p key={issue}>{t(`checks.${issue}`)}</p>
                  ))}
                  {Object.entries(c.rows).map(([code, rows]) => (
                    <p key={code}>
                      {code} · {t('checks.sourceRows', { rows: rows.join(', ') })}
                    </p>
                  ))}
                </div>
              ))}
            </details>
          )}
          <div
            className={
              current
                ? 'grid min-w-0 items-start gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(15rem,34%)]'
                : ''
            }
          >
            {current && (
              <div
                ref={detail}
                tabIndex={-1}
                className="min-w-0 space-y-2 rounded-lg border p-2 lg:col-start-2 lg:row-start-1"
                role="region"
                aria-label={t('position')}
              >
                <p>
                  {t('line', { n: current.number })} · {current.label} · {period(current)} ·{' '}
                  {amount(current)} · {unit(current)}
                </p>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    anchor.current = current.id
                    selectRow(null)
                  }}
                >
                  {t('locate')}
                </Button>
                {current.code ? (
                  <>
                    <p>
                      {current.code} ·{' '}
                      {t('rule', {
                        rule: current.rule ?? '—',
                        version: current.chart_version ?? '—',
                      })}
                    </p>
                    {current.meaning && (
                      <div className="space-y-1 wrap-anywhere">
                        {!current.meaning.available && <p role="status">{t('checkDefinition')}</p>}
                        {current.meaning.pin && (
                          <>
                            <p>
                              {t('definition')} · {current.meaning.name} ·{' '}
                              {current.meaning.revision}
                            </p>
                            <p>
                              {t('release')} · {current.meaning.pin.publication}
                            </p>
                            <details>
                              <summary className="cursor-pointer py-2">
                                {t('traceDefinition')}
                              </summary>
                              <p>{current.meaning.pin.version}</p>
                              <p>
                                {t('roleVersion')} · {current.meaning.pin.role}
                              </p>
                              {current.meaning.pin.dimensions.map((a) => (
                                <p key={a.axis}>
                                  {t('axis.' + a.field)} = {a.value} · {a.axis}
                                </p>
                              ))}
                              <p>SHA-256 · {current.meaning.pin.digest}</p>
                            </details>
                          </>
                        )}
                      </div>
                    )}
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        anchor.current = ''
                        trace(current.id)
                        selectRow(null)
                      }}
                    >
                      {t('lookup')}
                    </Button>
                  </>
                ) : (
                  <>
                    <p>{location(current)}</p>
                    <p>
                      {current.unit_source
                        ? t(`unitEvidence.${current.unit_source}`)
                        : t('unitEvidence.unknown')}
                    </p>
                    {current.mapping_issue && (
                      <p role="status">{t(`issue.${current.mapping_issue}`)}</p>
                    )}
                    {current.label_parts.map(([page, line, label]) => (
                      <p key={page + '-' + line}>
                        {t('page', { n: page })} · {t('line', { n: line })} ·{' '}
                        {label || t('numberOnly')}
                      </p>
                    ))}
                  </>
                )}
                <ReadingAction
                  key={current.id}
                  record
                  target={{ read_id: page.read_id, number: current.number, row_id: current.id }}
                  preview={[current.label, period(current), amount(current), unit(current)].join(
                    ' · ',
                  )}
                >
                  <p>
                    {t('citation', {
                      version: page.version_no,
                      revision: page.rendition_no,
                      layer: t(page.layer),
                      number: current.number,
                    })}
                  </p>
                  <p>{current.id}</p>
                </ReadingAction>
              </div>
            )}
            {!page.rows.length ? (
              <p>{page.layer === 'standard' && page.scanned === 0 ? t('rawOnly') : t('noRows')}</p>
            ) : (
              <div className="min-w-0 space-y-2">
                {!source && (
                  <Button type="button" variant="outline" onClick={() => showPlot(!plot)}>
                    {plot ? r('table') : t('chart')}
                  </Button>
                )}
                {plot && !source ? (
                  <figure>
                    <figcaption>{t('coverage')}</figcaption>
                    {Object.entries(Object.groupBy(page.rows, unit)).map(([group, rows]) => {
                      const max = Math.max(
                        0,
                        ...(rows ?? []).map((a) =>
                          plottable(a) ? Math.abs(numeric(a.value) ?? 0) : 0,
                        ),
                      )
                      return (
                        <div key={group}>
                          <strong>{group}</strong>
                          {rows?.map((row) => {
                            const n = numeric(row.value)
                            return (
                              <div
                                key={row.id}
                                className="grid grid-cols-[1fr_1fr_30%] items-center gap-2 border-t"
                              >
                                <span>
                                  {row.number} · {row.label} · {period(row)}
                                </span>
                                {n !== null && plottable(row) && row.unit ? (
                                  <ValueBar n={n} max={max} />
                                ) : (
                                  <span>{r('skip')}</span>
                                )}
                                {choose(row)}
                              </div>
                            )
                          })}
                        </div>
                      )
                    })}
                  </figure>
                ) : (
                  <div
                    className="overflow-x-auto"
                    tabIndex={0}
                    role="region"
                    aria-label={t(page.layer)}
                  >
                    <table className="w-full min-w-[36rem] text-left">
                      <thead>
                        <tr>
                          {(
                            ['number', 'field', 'period', 'value', 'unit', 'position'] as const
                          ).map((k) => (
                            <th key={k} className="p-1">
                              {t(k)}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {page.rows.map((row) => (
                          <tr key={row.id} className="border-t [&_td]:p-1">
                            <td>{row.number}</td>
                            <td>{row.label}</td>
                            <td>{period(row)}</td>
                            <td>{choose(row)}</td>
                            <td>{unit(row)}</td>
                            <td>
                              {row.code ?? location(row)}
                              {row.meaning?.available === false && current?.id !== row.id && (
                                <p>{t('checkDefinition')}</p>
                              )}
                              {row.mapping_issue && current?.id !== row.id && (
                                <p>{t(`issue.${row.mapping_issue}`)}</p>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={!stack.length}
                    onClick={() => {
                      paginate(stack.slice(0, -1))
                      selectRow(null)
                    }}
                  >
                    {r('prev')}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={!page.next_cursor}
                    onClick={() => {
                      if (page.next_cursor) paginate([...stack, page.next_cursor])
                      selectRow(null)
                    }}
                  >
                    {r('next')}
                  </Button>
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  )
}
