'use client'

import { useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import { Link } from '@/i18n/navigation'
import type { ReadingPage } from '@/contracts/library'
import type { Detail, Reading } from '@/contracts/sharing'
import { paths } from '../model/library'
import { downloadShare, readShare } from '../api/sharing'
import { OriginalTable } from './original-table'

export function ShareReader({
  detail: d,
  csrfToken,
  refresh,
}: {
  detail: Detail
  csrfToken: string
  refresh: () => void
}): React.JSX.Element {
  const t = useTranslations('library.sharing'),
    name = useTranslations('library.authorizations.terms')
  const receipt = useTranslations('library.reads')
  const [window, setWindow] = useState<{ kind: Reading; page: ReadingPage }>()
  const [download, setDownload] = useState<string>()
  const busy = useRef(false)
  const [pending, setPending] = useState(false)
  const [uncertain, setUncertain] = useState(false)
  async function open(
    kind: Reading | 'download',
    offset: number = 0,
    sheet: number = 0,
  ): Promise<void> {
    if (busy.current || uncertain) return
    busy.current = true
    setPending(true)
    setWindow(undefined)
    setDownload(undefined)
    try {
      if (kind === 'download') setDownload(await downloadShare(d))
      else setWindow({ kind, page: await readShare(d, kind, offset, sheet, csrfToken) })
    } catch {
      setUncertain(true)
      refresh()
    } finally {
      busy.current = false
      setPending(false)
    }
  }
  const history =
    paths.consents + '?view=reads&material_id=' + d.material + '&version_no=' + d.version
  return (
    <section className="min-w-0 space-y-3">
      <div className="flex flex-wrap gap-2">
        {!uncertain &&
          d.available.map((k) =>
            k !== 'original' || d.original_readable ? (
              <Button key={k} type="button" disabled={pending} onClick={() => void open(k)}>
                {t('open', { kind: name(k) })}
              </Button>
            ) : null,
          )}
        {!uncertain && d.terms?.use === 'download' && d.available.includes('original') && (
          <Button
            variant="outline"
            type="button"
            disabled={pending}
            onClick={() => void open('download')}
          >
            {t('download')}
          </Button>
        )}
        <Link className="inline-flex min-h-11 items-center underline" href={history}>
          {t('history')}
        </Link>
      </div>
      {pending && <p role="status">{t('reading')}</p>}
      {uncertain && <p role="alert">{t('unknownRead')}</p>}
      {download && <p role="status">{receipt('receipt', { id: download })}</p>}
      {window && (
        <Window
          page={window.page}
          kind={window.kind}
          load={(offset, sheet) => void open(window.kind, offset, sheet)}
        />
      )}
    </section>
  )
}
function Window({
  page,
  kind,
  load,
}: {
  page: ReadingPage
  kind: Reading
  load: (offset: number, sheet: number) => void
}): React.JSX.Element {
  const r = useTranslations('library.reader'),
    t = useTranslations('library.sharing')
  const receipts = useTranslations('library.reads')
  const [seek, locate] = useState<number>()
  const end = page.offset + page.rows.length
  return (
    <div className="min-w-0 space-y-2">
      {page.sheets.length > 1 && (
        <label>
          {r('sheet')}
          <select
            className="block max-w-full rounded-md border p-2"
            value={page.sheet}
            onChange={(e) => load(0, Number(e.target.value))}
          >
            {page.sheets.map((s, i) => (
              <option key={i} value={i}>
                {s}
              </option>
            ))}
          </select>
        </label>
      )}
      <p role="status">
        {r(page.kind === 'pages' ? 'pageRange' : 'range', {
          version: page.version_no,
          scanned: page.scanned,
          count: page.total,
          start: end ? page.offset + 1 : 0,
          end,
        })}
      </p>
      <p className="text-muted-foreground text-xs">{receipts('receipt', { id: page.read_id })}</p>
      {page.kind === 'table' ? (
        <OriginalTable
          page={page}
          labels={page.columns.map((c, i) =>
            kind === 'table' && t.has('columns.' + c)
              ? t('columns.' + c)
              : r('column', { n: i + 1, name: c.trim() || '—' }),
          )}
          chart={null}
          seek={seek}
          locate={locate}
        >
          {null}
        </OriginalTable>
      ) : (
        <ol className="max-h-[55vh] overflow-y-auto rounded-md border p-3">
          {page.rows.map((row) => (
            <li
              key={row.number}
              value={row.number}
              className={
                page.kind === 'pages'
                  ? 'border-b py-2 whitespace-pre-wrap'
                  : 'list-inside list-decimal whitespace-pre-wrap'
              }
            >
              {page.kind === 'pages' ? r('page', { page: row.number }) : null}
              <span>{row.values[0] || (page.kind === 'pages' ? r('blankPage') : '')}</span>
            </li>
          ))}
        </ol>
      )}
      <div className="flex flex-wrap gap-3">
        <Button
          variant="outline"
          type="button"
          disabled={!page.offset}
          onClick={() => load(Math.max(0, page.offset - 20), page.sheet)}
        >
          {r('prev')}
        </Button>
        <Button
          variant="outline"
          type="button"
          disabled={end >= page.total || !page.rows.length || end > 100000}
          onClick={() => load(end, page.sheet)}
        >
          {r('next')}
        </Button>
      </div>
    </div>
  )
}
