'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { Link } from '@/i18n/navigation'
import { CrossAppLink } from '@/components/common/cross-app-link'
import { Button } from '@/components/ui/button'
import type { Finding, Verification } from '@/contracts/verification'
import { useEditionReferences, useVerification } from '../api/verification'
import { paths } from '../model/library'

type HistoryProps = { material: string; version: number; holding: string | null }
const stamp = (value: string): string => value.replace('T', ' ').replace(/Z$/, ' UTC')
const link = 'inline-flex min-h-11 items-center underline underline-offset-4'
const grid = 'grid min-w-0 gap-3 md:grid-cols-2'

export function VerificationHistory({
  material,
  version,
  holding,
}: HistoryProps): React.JSX.Element {
  const t = useTranslations('library.verification')
  const [page, setPage] = useState(1)
  const [open, setOpen] = useState(false)
  const result = useEditionReferences(material, version, holding, page, open)
  const shown = result.isSuccess && !result.isFetching ? result.data : null
  return (
    <div className="min-w-0 text-sm">
      <button type="button" className={link} aria-expanded={open} onClick={() => setOpen(!open)}>
        {t('title')} · v{version}
      </button>
      {open && (
        <div className="bg-muted/50 space-y-2 rounded-lg p-3 break-words">
          {shown ? (
            <>
              {!shown.entries.length && <p>{t('empty')}</p>}
              <ul className="divide-y">
                {shown.entries.map((row) => (
                  <li key={row.reference} className="py-1">
                    <Link className={link} href={'/library?verification=' + row.reference}>
                      {row.name} · {t(row.app)} · {stamp(row.created_at)}
                    </Link>
                    <p>
                      {t('revision', { n: row.reference.split('.')[1] })} ·{' '}
                      {t('status.' + row.status)}
                    </p>
                  </li>
                ))}
              </ul>
            </>
          ) : result.isError ? (
            <p role="alert">{t('unavailable')}</p>
          ) : (
            <p role="status">{t('loading')}</p>
          )}
          <div className="flex flex-wrap gap-2">
            {page > 1 && (
              <Button variant="outline" onClick={() => setPage(page - 1)}>
                {t('previous')}
              </Button>
            )}
            {shown?.more && (
              <Button variant="outline" onClick={() => setPage(page + 1)}>
                {t('next')}
              </Button>
            )}
            {result.isError && <Button onClick={() => void result.refetch()}>{t('retry')}</Button>}
          </div>
        </div>
      )}
    </div>
  )
}

export function VerificationPanel({ reference }: { reference: string | null }): React.JSX.Element {
  const t = useTranslations('library.verification')
  const result = useVerification(reference)
  return (
    <section className="min-w-0 space-y-4 rounded-lg border p-3 text-sm [overflow-wrap:anywhere] break-words sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-x-4">
        <h2 className="text-lg font-semibold">{t('title')}</h2>
        <Link href="/library" className={link}>
          {t('back')}
        </Link>
      </div>
      {!reference ? (
        <p role="alert">{t('invalid')}</p>
      ) : (
        <>
          {result.isFetching ? (
            <p role="status">{t('loading')}</p>
          ) : result.isSuccess ? (
            <Requirement row={result.data} />
          ) : (
            <p role="alert">{t('unavailable')}</p>
          )}
          <p className="text-muted-foreground">
            {t('originalRef')} · {reference}
          </p>
          <Button
            type="button"
            variant="outline"
            disabled={result.isFetching}
            onClick={() => void result.refetch()}
          >
            {t('retry')}
          </Button>
        </>
      )}
    </section>
  )
}

function Requirement({ row }: { row: Verification }): React.JSX.Element {
  const t = useTranslations('library.verification')
  const permissions = useTranslations('library.authorizations')
  const requested = row.selection
  const cycle = requested?.cycle
  const reason = row.reason
  return (
    <>
      <div className="bg-muted/50 space-y-1 rounded-lg p-3">
        <h3 className="text-base font-semibold">
          {row.name} · {t('status.' + row.status)}
        </h3>
        {reason && t.has('reason.' + reason) && <p>{t('reason.' + reason)}</p>}
        <p>
          {t(row.app)} · {t('revision', { n: row.reference.split('.')[1] })} ·{' '}
          {stamp(row.created_at)}
        </p>
        <p>
          {[row.subject, row.start, row.end].filter(Boolean).join(' · ')} ·{' '}
          {t('reading.' + row.reading)}
        </p>
        {row.industry && (
          <p>
            {row.industry} · {t('classification', { n: row.classification_revision ?? '—' })}
          </p>
        )}
        {(row.codes.length > 0 || row.topics.length > 0) && (
          <p>{[...row.codes, ...row.topics].join(' · ')}</p>
        )}
        {requested && (
          <>
            <p>
              {t('mode.' + requested.mode)} {requested.at && stamp(requested.at)}{' '}
              {requested.initial_only && t('initial')}
            </p>
            {requested.fixed && (
              <p>
                {requested.fixed.material_id} · v{requested.fixed.version_no} · SHA-256{' '}
                {requested.fixed.sha256}
              </p>
            )}
            {requested.max_age_seconds !== null && (
              <p>{t('wanted', { n: requested.max_age_seconds })}</p>
            )}
            {requested.sources.length > 0 && (
              <p>
                {t('permitted')} · {requested.sources.join(' · ')}
              </p>
            )}
          </>
        )}
        {cycle && (
          <p>
            {t('round', {
              subscription: cycle.subscription,
              round: cycle.number,
              member: cycle.member,
              n: cycle.delivery_revision,
            })}
          </p>
        )}
        {row.task_ref && (
          <p>
            {t('request')} · {row.task_ref}
          </p>
        )}
        {row.app === 'knowbench' && row.task_ref && (
          <CrossAppLink
            to="knowbench.verification"
            values={{ verification: row.reference }}
            className={link}
            fallback={<span>{permissions('workUnavailable')}</span>}
          >
            {t('assignment')}
          </CrossAppLink>
        )}
      </div>
      {row.editions.map((c) => (
        <article key={c.material_id + '.' + c.version_no} className="space-y-2">
          <h3 className="text-base font-semibold">
            {c.name} · v{c.version_no}
          </h3>
          {c.disclosed_on && (
            <p>
              {t('time.disclosed')} · {c.disclosed_on}
            </p>
          )}
          {c.progress && (
            <p>
              {t('progress.' + c.progress.state)}
              {c.progress.reason && ' · ' + t('issue.' + c.progress.reason)}
              {c.progress.rule && ' · ' + c.progress.rule}
              {c.progress.missing.length > 0 && ' · ' + c.progress.missing.join(' · ')}
            </p>
          )}
          {c.rendition_no && (
            <p>
              {t('reading.' + row.reading)} · v{c.rendition_no}
            </p>
          )}
          {c.finding ? <Evidence result={c.finding} /> : <p>{t('reason.evidence_missing')}</p>}
          {c.prior && (
            <details>
              <summary className="min-h-11 cursor-pointer py-2 font-medium">{t('prior')}</summary>
              <Evidence result={c.prior} />
            </details>
          )}
          <details>
            <summary className="min-h-11 cursor-pointer py-2">{t('hashes')}</summary>
            <p>
              {c.material_id} · SHA-256 {c.sha256}
            </p>
            {c.rendition_sha256 && (
              <p>
                {t('reading.' + row.reading)} · SHA-256 {c.rendition_sha256}
              </p>
            )}
          </details>
          {c.in_library && (
            <Link className={link} href={paths.library(null, c.material_id, c.version_no)}>
              {t('material', { version: c.version_no })}
            </Link>
          )}
        </article>
      ))}
      <p className="text-muted-foreground">{t('notice')}</p>
    </>
  )
}

function Evidence({ result }: { result: Finding }): React.JSX.Element {
  const t = useTranslations('library.verification')
  return (
    <div className="space-y-2">
      <p>
        {t('mode.' + result.mode)} ·{' '}
        {t.has('reason.' + result.reason)
          ? t('reason.' + result.reason)
          : t('state.' + result.state)}
      </p>
      {result.publication && (
        <p>
          {t('edition')} · {result.publication} · {result.revision}
        </p>
      )}
      {result.at && (
        <p>
          {t('at')} · {stamp(result.at)}
        </p>
      )}
      {result.through && (
        <p className="font-medium">
          {t('through')} · {stamp(result.through)}
        </p>
      )}
      {result.rule !== null && <p>{t('rule', { n: result.rule })}</p>}
      {result.lag_seconds !== null && <p>{t('lag', { n: result.lag_seconds })}</p>}
      {result.expires && (
        <p>
          {t('expires')} · {stamp(result.expires)}
        </p>
      )}
      <div className={grid}>
        {result.observations.map((o, i) => (
          <details
            key={o.source + '.' + o.record + '.' + i}
            className="min-w-0 space-y-1 rounded-lg border px-3 pb-2"
          >
            <summary className="min-h-11 cursor-pointer py-3 font-medium">
              {o.source} · {t('proof.' + o.proof)} · {o.through ? stamp(o.through) : t('noThrough')}
            </summary>
            <p>
              {t('record')} · {o.record} · r{o.revision}
            </p>
            {o.initial !== null && <p>{t(o.initial ? 'initial' : 'subsequent')}</p>}
            <p>
              {t('changes')} · {o.changes.map((k) => t('change.' + k)).join(' · ')}
            </p>
            {o.gap && (
              <p className="text-amber-700 dark:text-amber-300">
                {t('gap')} · {o.gap}
              </p>
            )}
            {(
              [
                'checked',
                'since',
                'through',
                'disclosed',
                'effective',
                'discovered',
                'obtained',
                'withdrawn',
                'expires',
              ] as const
            ).map((key) => {
              const instant = o[key]
              return instant ? (
                <p key={key}>
                  {t('time.' + key)} · {stamp(instant)}
                </p>
              ) : null
            })}
          </details>
        ))}
      </div>
    </div>
  )
}
