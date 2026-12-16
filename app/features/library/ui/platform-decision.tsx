'use client'

import { useFormatter, useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import type { PlatformPreview, PlatformReceipt } from '@/contracts/library'

export function DecisionPreview({
  current,
  prior,
  nameOf,
  busy,
  confirm,
  cancel,
}: {
  current: PlatformPreview
  prior: PlatformPreview | undefined
  nameOf: (id: string) => string
  busy: boolean
  confirm: () => void
  cancel: () => void
}) {
  const t = useTranslations('library.consents')
  const format = useFormatter()
  return (
    <section className="bg-muted/40 space-y-3 rounded-lg border p-3 [overflow-wrap:anywhere]">
      <h3 className="font-medium">{t('impact')}</h3>
      {prior && (
        <div role="status" className="space-y-1 border-l-2 pl-2">
          <p>{t('changed')}</p>
          <p>{t('access', { sent: prior.released, pending: prior.in_flight })}</p>
          {(['stop', 'independent'] as const).map((group) => (
            <p key={group}>
              {t(group, { count: prior[group].length })}{' '}
              {prior[group]
                .map(
                  (g) =>
                    g.executor_app +
                    ' · ' +
                    g.ref +
                    ' · ' +
                    t('revision', { revision: g.revision }),
                )
                .join(' / ')}
            </p>
          ))}
          <p className="font-medium">{t('current')}</p>
        </div>
      )}
      <p>
        {current.items
          .map((item) => nameOf(item.material_id) + ' v' + item.version_no)
          .join(' · ') || t('processOnly')}
      </p>
      {(['stop', 'independent'] as const).map((group) => (
        <div key={group}>
          <h4 className="font-medium">{t(group, { count: current[group].length })}</h4>
          <ul className="space-y-1 text-xs">
            {current[group].map((grant) => (
              <li key={grant.grant_id}>
                {grant.executor_app} · {grant.ref} · {t('revision', { revision: grant.revision })} ·{' '}
                {t('until', {
                  date: format.dateTime(new Date(grant.expires_at), {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  }),
                })}
              </li>
            ))}
          </ul>
        </div>
      ))}
      <p>{t('access', { sent: current.released, pending: current.in_flight })}</p>
      <p className="text-muted-foreground text-xs">{t('withdrawHint')}</p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" disabled={busy} onClick={cancel}>
          {t('cancel')}
        </Button>
        <Button type="button" variant="destructive" disabled={busy} onClick={confirm}>
          {t('withdraw')}
        </Button>
      </div>
    </section>
  )
}

export function DecisionReceipt({
  receipt,
  check,
  checking,
}: {
  receipt: PlatformReceipt
  check: () => void
  checking: boolean
}) {
  const t = useTranslations('library.consents')
  const format = useFormatter()
  const { preview } = receipt
  return (
    <div role="status" className="space-y-1 rounded-lg border p-3 text-sm [overflow-wrap:anywhere]">
      <p className="font-medium">{t(receipt.synced_at ? 'synced' : 'pendingSync')}</p>
      <p>
        {preview.app} · {t.has(`kind.${preview.kind}`) ? t(`kind.${preview.kind}`) : preview.kind} ·{' '}
        {preview.ref}
      </p>
      <p>
        {t('effect', {
          count: preview.stop.length,
          at: format.dateTime(new Date(receipt.effective_at), {
            dateStyle: 'medium',
            timeStyle: 'medium',
          }),
        })}
      </p>
      <p className="text-muted-foreground text-xs">
        {t('operation', { operation: receipt.operation_id })}
      </p>
      {!receipt.synced_at && (
        <Button type="button" disabled={checking} variant="outline" onClick={check}>
          {t('check')}
        </Button>
      )}
    </div>
  )
}
