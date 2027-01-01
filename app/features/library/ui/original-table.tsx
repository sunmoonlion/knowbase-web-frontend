'use client'

import { useTranslations } from 'next-intl'
import { useRef, useState, type ReactNode } from 'react'
import type { ReadingPage } from '@/contracts/library'
import { numeric, ValueBar } from './value-bar'

export function OriginalTable({
  page,
  labels,
  chart,
  seek,
  locate,
  children,
}: {
  children: ReactNode
  locate: (number: number) => void
  seek?: number
  page: ReadingPage
  labels: string[]
  chart: number | null
}) {
  const t = useTranslations('library.reader')
  const [field, setField] = useState<{ number: number; column: number }>()
  const source = useRef<HTMLElement>(null)
  const grid = useRef<HTMLDivElement>(null)
  const members = page.members === 'pending' ? undefined : page.members
  const row = page.rows.find((r) => r.number === (seek ?? page.rows[0]?.number))
  const selected =
    field && row && field.number === row.number
      ? { number: row.number, field: field.column, value: row.values[field.column] }
      : null
  const name = (v: string | null) => (v === null ? t('uncomputed') : v.trim() ? v : t('empty'))
  const bars = page.rows.map((row) => numeric(chart === null ? null : row.values[chart]))
  const max = Math.max(...bars.map((n) => Math.abs(n ?? 0)))
  function choose(number: number, column?: number) {
    locate(number)
    setField(column === undefined ? undefined : { number, column })
    if (members) requestAnimationFrame(() => source.current?.focus())
  }
  function original(number: number) {
    return (
      <button
        type="button"
        data-source-row={number}
        className="min-h-10 min-w-10 underline"
        aria-label={t(members ? 'viewOrigin' : 'chooseRow', { n: number })}
        onClick={() => choose(number)}
      >
        {number}
        {members && <span className="block text-xs">{t('viewEvidence')}</span>}
      </button>
    )
  }
  const cell = (row: ReadingPage['rows'][number], i: number) => (
    <button
      type="button"
      className="min-h-10 min-w-10 px-1 underline underline-offset-4"
      onClick={() => choose(row.number, i)}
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
      <div
        className={
          members
            ? 'grid min-w-0 items-start gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(15rem,34%)]'
            : 'space-y-3'
        }
      >
        <div className="min-w-0" ref={grid}>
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
                      <th scope="row">{original(row.number)}</th>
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
                    {original(row.number)}
                    {n === null ? <span>{t('skip')}</span> : <ValueBar n={n} max={max} />}
                    {cell(row, chart)}
                  </div>
                )
              })}
            </figure>
          )}
        </div>
        <div className="min-w-0 space-y-2">
          {row?.member && members && (
            <section
              aria-label={t('memberDetail')}
              ref={source}
              tabIndex={-1}
              className="space-y-1 rounded-md border p-3 text-sm wrap-anywhere"
            >
              <h4 className="font-medium">{t('memberDetail')}</h4>
              <p>
                {t('source', {
                  version: page.version_no,
                  sheet: page.sheets[page.sheet] || 'CSV',
                  row: row.number,
                  column: labels[members.value_column],
                })}
              </p>
              <p>
                {t('raw', {
                  value: [
                    name(row.values[members.value_column]),
                    name(row.values[members.unit_column]),
                  ].join(' '),
                })}
              </p>
              <p>
                {labels[members.unit_column]} · {name(row.values[members.unit_column])}
              </p>
              <p>{t('fact', { n: row.number, id: row.member.fact })}</p>
              <p>{t('evidence', { at: row.member.observed_at, id: row.member.id })}</p>
              {row.member.corrected && <p>{t('corrected')}</p>}
              {row.member.empty && <p>{t('emptyObservation')}</p>}
              <button
                type="button"
                className="min-h-10 underline"
                onClick={() => {
                  const anchor = grid.current?.querySelector<HTMLButtonElement>(
                    'button[data-source-row="' + row.number + '"]',
                  )
                  anchor?.focus()
                  anchor?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
                }}
              >
                {t('backToRow')}
              </button>
            </section>
          )}
          {selected && selected.field !== members?.value_column && (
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

          {children}
        </div>
      </div>
    </>
  )
}
