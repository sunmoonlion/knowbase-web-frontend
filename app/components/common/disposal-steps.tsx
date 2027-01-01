'use client'
import { useFormatter, useTranslations } from 'next-intl'
import type { Steps } from '@/contracts/disposal-evidence'
export function Moment({ value }: { value: string }) {
  const format = useFormatter()
  return (
    <time dateTime={value}>
      {format.dateTime(new Date(value), {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: 'Asia/Shanghai',
      })}
    </time>
  )
}

export function DisposalSteps({ steps }: { steps: Steps }) {
  const t = useTranslations('disposalEvidence')
  if (!steps.length) return null
  return (
    <section className="space-y-2" aria-label={t('progress')}>
      <h3 className="font-semibold">{t('progress')}</h3>
      <ol className="divide-y">
        {steps.map((step) => (
          <li key={step.operation} className="py-1">
            {t('version', { version: step.version })} · {t('part.' + step.part)} ·{' '}
            {t('status.' + step.state)}
            {step.part === 'supply' && step.state === 'waiting' && <p>{t('copyPending')}</p>}
            {step.keep_until && (
              <p>
                {t('sourceTerm')} <Moment value={step.keep_until} />
              </p>
            )}
            {step.reasons.length > 0 && (
              <p>{step.reasons.map((r) => t('effect.' + r)).join(' / ')}</p>
            )}
            <p className="text-muted-foreground text-xs">
              <Moment value={step.updated} />
            </p>
          </li>
        ))}
      </ol>
    </section>
  )
}
