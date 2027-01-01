'use client'

import { useTranslations } from 'next-intl'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import type { Correction } from '@/contracts/library'
import { Link } from '@/i18n/navigation'
import { useCorrection, useEntry, useRenditions } from '../api/library'
import { paths } from '../model/library'
import { TableReader } from './table-reader'

type Session = { csrfToken: string }
export function CorrectionPanel({
  event,
  csrfToken,
}: Session & { event?: string | null }): React.JSX.Element {
  const t = useTranslations('library.correction')
  return (
    <section className="min-w-0 space-y-4 rounded-lg border p-4 break-words">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">{t('title')}</h2>
        <Link href="/library" className="underline">
          {t('back')}
        </Link>
      </div>
      {event ? <Receipt event={event} csrfToken={csrfToken} /> : <p role="alert">{t('denied')}</p>}
    </section>
  )
}

function Receipt({ event, csrfToken }: Session & { event: string }): React.JSX.Element {
  const t = useTranslations('library.correction')
  const result = useCorrection(event)
  const row = result.isSuccess && !result.isFetching ? result.data : null
  return (
    <>
      {row?.kind === 'publication' ? (
        <Publication row={row} />
      ) : row ? (
        <>
          <p>{t('basis', { version: row.version_no, previous: row.previous })}</p>
          {row.replacement && <p>{t('changed', { edition: row.replacement })}</p>}
          <p>{row.current ? t('current', { edition: row.current }) : t('pending')}</p>
          <p className="text-muted-foreground text-sm break-all">
            {t('receipt', { id: row.read_id })}
          </p>
          <p>{t('note')}</p>
          {row.holding_id ? (
            <Tables row={row} holding={row.holding_id} csrfToken={csrfToken} />
          ) : (
            <p>{t('delegated')}</p>
          )}
        </>
      ) : result.isError ? (
        <p role="alert">{t('denied')}</p>
      ) : (
        <p role="status">{t('loading')}</p>
      )}
      <Button
        type="button"
        variant="outline"
        disabled={result.isFetching}
        onClick={() => void result.refetch()}
      >
        {t('retry')}
      </Button>
    </>
  )
}

function Publication({
  row,
}: {
  row: Extract<Correction, { kind: 'publication' }>
}): React.JSX.Element {
  const t = useTranslations('library.correction')
  const revised = row.revised
  return (
    <>
      <p>{t('published', { version: row.version_no })}</p>
      {row.read_id && (
        <p className="text-muted-foreground text-sm break-all">
          {t('receipt', { id: row.read_id })}
        </p>
      )}
      <p>{t('note')}</p>
      {!row.holding_id && <p>{t('delegated')}</p>}
      {!revised && <p>{t('separate')}</p>}
      <div className="flex flex-wrap gap-3">
        {row.holding_id && (
          <Link
            className="py-2 underline"
            href={paths.library(null, row.material_id, row.version_no, null, row.holding_id)}
          >
            {t('original', { n: row.version_no })}
          </Link>
        )}
        {revised && (
          <Link
            className="py-2 underline"
            href={paths.library(
              null,
              row.material_id,
              revised.version_no,
              null,
              revised.holding_id,
            )}
          >
            {t('revised', { n: revised.version_no })}
          </Link>
        )}
      </div>
    </>
  )
}

function Tables({
  row,
  holding,
  csrfToken,
}: Session & { row: Extract<Correction, { kind: 'table' }>; holding: string }): React.JSX.Element {
  const t = useTranslations('library.correction')
  const [choice, select] = useState<number>()
  const entry = useEntry(row.material_id, row.version_no, holding)
  const all = useRenditions(row.material_id, row.version_no, holding)
  if (entry.isError || all.isError) return <p role="alert">{t('denied')}</p>
  if (!entry.isSuccess || !all.isSuccess || entry.isFetching || all.isFetching)
    return <p role="status">{t('loading')}</p>
  const editions = all.data.filter((r) => r.kind === 'table' && r.status === 'ready' && r.sha256)
  const current = editions.filter((r) => r.current)
  const numbers = Array.from(
    new Set([row.previous, row.replacement, row.current].filter((n): n is number => n !== null)),
  )
  if (
    (current[0]?.rendition_no ?? null) !== row.current ||
    current.length > 1 ||
    numbers.some((n) => editions.filter((r) => r.rendition_no === n).length !== 1)
  )
    return <p role="alert">{t('denied')}</p>
  const pin = editions.find((r) => r.rendition_no === choice)
  return (
    <>
      <h3 className="font-medium break-all">{entry.data.material.name}</h3>
      <div className="flex flex-wrap gap-2">
        {numbers.map((n) => (
          <Button
            key={n}
            type="button"
            aria-pressed={choice === n}
            variant={choice === n ? 'default' : 'outline'}
            onClick={() => select(n)}
          >
            {t(n === row.previous ? 'prior' : n === row.replacement ? 'updated' : 'latest', { n })}
          </Button>
        ))}
      </div>
      {pin?.sha256 && (
        <TableReader
          key={choice}
          csrfToken={csrfToken}
          entry={entry.data}
          pin={{ kind: 'table', rendition_no: pin.rendition_no, sha256: pin.sha256 }}
        />
      )}
    </>
  )
}
