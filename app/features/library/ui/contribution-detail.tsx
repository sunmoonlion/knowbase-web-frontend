'use client'

import { useState } from 'react'
import { useFormatter, useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import { ReviewFacts, SubmittedCopies } from '@/components/common/contribution-copy'
import type { Application } from '@/contracts/contributions'
import { Link } from '@/i18n/navigation'
import type { Edit } from '../api/contributions'
import { paths } from '../model/library'
import { DraftForm } from './contribution-draft'

function Impact({ row }: { row: Application }): React.JSX.Element | null {
  const t = useTranslations('library.contributions')
  const f = useTranslations('contributionCopy.field')
  const left = row.remaining
  if (!left) return null
  return (
    <div className="space-y-2 rounded-lg border p-4 text-sm">
      <h3 className="font-medium">{t('impact')}</h3>
      <p>{left.sources ? t('independent', { count: left.sources }) : t('last')}</p>
      <ul className="list-disc space-y-1 pl-5">
        {(['body', 'attachment', 'signature'] as const).map((k) =>
          row.disclosure[k] ? (
            <li key={k}>
              {f(k)} · {t(left[k] ? 'kept' : 'removed')}
            </li>
          ) : null,
        )}
      </ul>
      <p>{t('private')}</p>
    </div>
  )
}

export function ContributionDetail({
  row,
  edit,
  refresh,
}: {
  row: Application
  edit: Edit
  refresh: () => void
}): React.JSX.Element {
  const t = useTranslations('library.contributions')
  const format = useFormatter()
  const [mode, set] = useState<'edit' | 'submit' | 'withdraw' | 'cancel'>()
  const mayEdit = ['draft', 'correction'].includes(row.state)
  const currentLink = paths.library(null, row.material, row.version)
  const confirmation = mode && mode !== 'edit' ? mode : null
  return (
    <section className="min-w-0 space-y-5 [overflow-wrap:anywhere]" aria-label={t('current')}>
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="font-semibold">
            {t('state.' + row.state)} · {t('revision', { revision: row.revision })}
          </h2>
          <p className="text-sm">{t('application', { id: row.application })}</p>
          <p className="text-muted-foreground text-xs">
            {format.dateTime(new Date(row.at), { dateStyle: 'medium', timeStyle: 'short' })}
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          disabled={edit.busy}
          onClick={refresh}
        >
          {t('refresh')}
        </Button>
      </header>
      {row.event && (
        <div className="bg-muted space-y-1 rounded-md p-3 text-sm">
          <p>{t(row.state === 'approved' ? 'awaiting' : 'updating')}</p>
          <p className="text-xs">{t('event', { event: row.event })}</p>
        </div>
      )}
      {row.state === 'pending' && <p>{t('wait')}</p>}
      {row.state === 'rejected' && <p>{t('refused')}</p>}
      {row.state === 'withdrawn' && !row.event && <p>{t('private')}</p>}
      {mode === 'edit' && mayEdit ? (
        <div className="grid items-start gap-6 md:grid-cols-2">
          <DraftForm
            material={row.material}
            version={row.version}
            original={row}
            edit={edit}
            close={() => set(undefined)}
          />
          <ReviewFacts value={row} />
        </div>
      ) : (
        <div className="grid items-start gap-6 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <SubmittedCopies value={row} />
          <ReviewFacts value={row} />
        </div>
      )}
      {confirmation && (
        <section className="space-y-3" aria-label={t('confirm.' + confirmation)}>
          {confirmation === 'cancel' && <Impact row={row} />}
          <p>{t('check.' + confirmation)}</p>
          <div className="flex flex-wrap gap-3">
            <Button
              type="button"
              className="min-h-11"
              disabled={edit.busy}
              onClick={() =>
                void edit.submit({
                  application: row.application,
                  revision: row.revision,
                  preview: row.preview,
                  action: confirmation,
                })
              }
            >
              {t('confirm.' + confirmation)}
            </Button>
            <Button
              type="button"
              className="min-h-11"
              disabled={edit.busy}
              variant="outline"
              onClick={() => set(undefined)}
            >
              {t('back')}
            </Button>
          </div>
        </section>
      )}
      {!mode && (
        <div className="flex flex-wrap gap-3">
          {row.state === 'draft' && (
            <Button
              className="min-h-11"
              disabled={edit.busy || !!row.missing.length}
              onClick={() => set('submit')}
            >
              {t('submit')}
            </Button>
          )}
          {mayEdit && (
            <Button
              className="min-h-11"
              variant="outline"
              disabled={edit.busy}
              onClick={() => set('edit')}
            >
              {t(row.state === 'draft' ? 'edit' : 'correct')}
            </Button>
          )}
          {(mayEdit || row.state === 'pending') && (
            <Button
              className="min-h-11"
              variant="outline"
              disabled={edit.busy}
              onClick={() => set('withdraw')}
            >
              {t('withdraw')}
            </Button>
          )}
          {row.state === 'approved' && (
            <Button
              className="min-h-11"
              variant="outline"
              disabled={edit.busy}
              onClick={() => set('cancel')}
            >
              {t('cancel')}
            </Button>
          )}
        </div>
      )}
      <Link href={currentLink} className="inline-flex min-h-11 items-center text-sm underline">
        {t('versionLink', { version: row.version })}
      </Link>
    </section>
  )
}
