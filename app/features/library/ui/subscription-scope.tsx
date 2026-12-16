'use client'

import { useSearchParams } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { Link } from '@/i18n/navigation'
import { Button } from '@/components/ui/button'
import { useSubscriptions } from '../api/library'

export function SubscriptionScope() {
  const t = useTranslations('library.consents')
  const search = useSearchParams()
  const id = search.get('subscription')
  const revision = search.get('revision')
  const scopes = useSubscriptions()
  const matched = scopes.data?.filter((s) => s.subscription_id === id) ?? []
  const row = matched.find((s) => String(s.revision) === revision)
  const latest = matched.reduce((n, s) => Math.max(n, s.revision), 0)
  const valid = search.getAll('subscription').length === 1 && search.getAll('revision').length === 1
  return (
    <div className="space-y-4 text-sm [overflow-wrap:anywhere]">
      <h1 className="text-xl font-semibold">{t('subscriptionTitle')}</h1>
      <p>{t('subscriptionHint')}</p>
      {scopes.isPending ? (
        <p role="status">{t('checkingScope')}</p>
      ) : scopes.isError ? (
        <p role="alert">{t('scopeUnavailable')}</p>
      ) : !row || !valid ? (
        <p role="status">{t('subscriptionNone')}</p>
      ) : (
        <section className="space-y-3 rounded-lg border p-4">
          <h2 className="font-medium">{row.purpose}</h2>
          <p>
            {row.subscription_id} · {t('revision', { revision: row.revision })}
          </p>
          {row.revision < latest && <p role="status">{t('olderScope', { revision: latest })}</p>}
          <p>{t('range', { start: row.starts_on, end: row.ends_on })}</p>
          <p>{t.has('by.' + row.by) ? t('by.' + row.by) : row.by}</p>
          <p>
            {[...row.subjects, ...row.doc_types, ...row.urls, row.topic]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </section>
      )}
      <div className="flex flex-wrap items-center gap-4">
        <Button
          variant="outline"
          disabled={scopes.isFetching}
          onClick={() => void scopes.refetch()}
        >
          {t('checkScope')}
        </Button>
        <Link href="/consents?view=issued&kind=subscription" className="underline">
          {t('scopeList')}
        </Link>
      </div>
    </div>
  )
}
