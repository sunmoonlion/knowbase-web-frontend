'use client'

import { useFormatter, useTranslations } from 'next-intl'
import { useState } from 'react'

import { OrganizationBill } from './organization-bill'
import { MaterialUseLink } from './material-use-link'
import { Link } from '@/i18n/navigation'
import { paths } from '../model/library'
import { Button } from '@/components/ui/button'
import { type ReceiptView, useReads } from '../api/library'
import { ErrorNote } from './error-note'

export function ReadReceipts(view: ReceiptView & { expanded?: boolean }): React.JSX.Element {
  const t = useTranslations('library.reads')
  const names = useTranslations('library.readings')
  const terms = useTranslations('library.authorizations.terms')
  const format = useFormatter()
  const [open, setOpen] = useState(view.expanded ?? false)
  const [all, setAll] = useState(false)
  const reads = useReads(all ? { ...view, version: 'all' } : view, open)
  const items = reads.data?.pages.flatMap((page) => page.items)
  return (
    <section className="space-y-3 rounded-lg border p-4">
      <button
        type="button"
        aria-expanded={open}
        className="font-medium"
        onClick={() => setOpen(!open)}
      >
        {t(view.owner ? 'title' : 'mine')} {open ? '▾' : '▸'}
      </button>
      {open && (
        <>
          <p className="text-muted-foreground text-xs">
            {t(view.owner ? 'ownerScope' : 'userScope')}
          </p>
          {!view.expanded && view.version && (
            <label className="flex min-h-10 items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={all}
                onChange={(event) => setAll(event.currentTarget.checked)}
              />
              {t('allVersions')}
            </label>
          )}
          {reads.isPending && <p role="status">{t('loading')}</p>}
          {!reads.isError && items?.length === 0 && <p className="text-sm">{t('none')}</p>}
          {!reads.isError && (
            <ul className="divide-y">
              {items?.map((r) => (
                <li key={r.receipt_id} className="space-y-1 py-2 text-sm break-words">
                  <p>
                    {format.dateTime(new Date(r.at), { dateStyle: 'medium', timeStyle: 'medium' })}
                    {' · '}
                    {r.version_no ? t('version', { version: r.version_no }) : t('unverified')}
                    {' · '}
                    {t.has(`operation.${r.operation}`)
                      ? t(`operation.${r.operation}`)
                      : t('unverified')}
                  </p>
                  <p className="text-muted-foreground text-xs">
                    {r.reader_role &&
                    ['operator', 'machine', 'system', 'executor'].includes(r.reader_role)
                      ? t(`role.${r.reader_role}`)
                      : t(r.mine ? 'role.self' : 'role.other')}
                    {' · '}
                    {r.app ?? t('role.unknown')}
                  </p>
                  {!view.id && <p className="break-all">{t('material', { id: r.material_id })}</p>}
                  {r.purpose && <p>{r.purpose}</p>}
                  <details className="text-xs break-all">
                    <summary className="cursor-pointer">
                      {t('receipt', { id: r.receipt_id })}
                    </summary>
                    {r.reading?.kind === 'sharing' && r.mine && (
                      <p>
                        <Link
                          className="inline-flex min-h-11 items-center underline"
                          href={
                            paths.consents +
                            '?view=received&kind=sharing&authorization_id=' +
                            r.reading.share
                          }
                        >
                          {t('shared', { id: r.reading.share, revision: r.reading.revision })}
                        </Link>
                        {' · '}
                        {terms(r.reading.delivery)} · {terms(r.reading.reading)} v
                        {r.reading.pin.revision}
                        {r.reading.range.kind !== 'original' &&
                          ' · ' +
                            t(r.reading.range.kind === 'pages' ? 'pages' : 'scope', {
                              count: r.reading.range.scanned,
                              positions: r.reading.range.returned.join(', ') || '—',
                            })}
                      </p>
                    )}
                    {r.reading && r.reading.kind !== 'sharing' && (
                      <p>
                        {r.reading.rendition &&
                          names(r.reading.rendition.kind) +
                            ' v' +
                            r.reading.rendition.rendition_no +
                            ' · '}
                        {(r.reading.kind === 'facts' || r.reading.kind === 'run_facts') &&
                          t(r.reading.layer) + ' · '}
                        {r.reading.kind === 'organization'
                          ? t('organization', {
                              first: r.reading.first,
                              last: r.reading.last,
                              task: r.reading.task,
                              operation: r.reading.operation,
                            })
                          : r.reading.kind === 'run_facts'
                            ? t('taskRows', { count: r.reading.ids.length })
                            : r.reading.kind === 'passages'
                              ? t('passages', {
                                  positions: r.reading.positions
                                    .map((pos) =>
                                      t(pos.page ? 'passagePage' : 'passageLine', {
                                        n: pos.page ?? pos.line ?? 0,
                                        first: pos.start + 1,
                                        last: pos.end,
                                      }),
                                    )
                                    .join(' · '),
                                })
                              : t(r.reading.kind === 'pages' ? 'pages' : 'scope', {
                                  count: r.reading.scanned,
                                  positions: r.reading.returned.join(', ') || '—',
                                })}
                      </p>
                    )}
                    {r.mine && r.reading?.kind === 'organization' && (
                      <OrganizationBill result={r.reading.bill} />
                    )}
                    <p>SHA-256 {r.sha256}</p>
                    {r.reference && <p>{t('reference', { id: r.reference })}</p>}
                    {r.grant_id && r.revision && (
                      <p>{t('grant', { id: r.grant_id, revision: r.revision })}</p>
                    )}
                    {r.method_call_id && <p>{t('method', { id: r.method_call_id })}</p>}
                    {r.function_call_id && <p>{t('call', { id: r.function_call_id })}</p>}
                  </details>
                  {r.mine && (
                    <MaterialUseLink
                      app={r.app}
                      process={r.process}
                      grant={r.grant_id}
                      material={r.material_id}
                      version={r.version_no}
                      call={r.method_call_id}
                    />
                  )}
                </li>
              ))}
            </ul>
          )}
          <ErrorNote error={reads.error} />
          {!reads.isError && reads.hasNextPage && (
            <Button
              size="sm"
              variant="outline"
              type="button"
              onClick={() => void reads.fetchNextPage()}
              disabled={reads.isFetching}
            >
              {t('older')}
            </Button>
          )}
          {reads.isError && (
            <Button type="button" variant="outline" onClick={() => void reads.refetch()}>
              {t('reload')}
            </Button>
          )}
        </>
      )}
    </section>
  )
}
