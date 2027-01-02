'use client'

import { useFormatter, useTranslations } from 'next-intl'
import type { ReactNode } from 'react'
import type { Edition, Opinion, Snapshot } from '@/contracts/contribution-copy'

export function ReaderCopy({
  value,
  attachment,
}: {
  value: Edition
  attachment?: ReactNode
}): React.JSX.Element {
  const t = useTranslations('contributionCopy')
  const f = useFormatter()
  const { title, body, source, signature, attachment: file } = value.disclosure
  return (
    <article
      className="min-w-0 space-y-3 rounded-lg border p-4 text-sm [overflow-wrap:anywhere]"
      aria-label={t('copy')}
    >
      <h3 className="text-lg font-semibold">{title}</h3>
      {signature && <p>{t('by', { name: signature })}</p>}
      {body && <p className="leading-7 whitespace-pre-wrap">{body}</p>}
      {file && (
        <div className="space-y-1">
          <p>{t('file', { media: file.media, bytes: f.number(file.size) })}</p>
          <p className="font-mono text-xs">SHA-256 {file.sha256}</p>
          {attachment}
        </div>
      )}
      {source && (
        <p className="text-muted-foreground whitespace-pre-wrap">{t('from', { source })}</p>
      )}
    </article>
  )
}

export function OpinionText({ value }: { value: Opinion }): React.JSX.Element {
  const t = useTranslations('contributionCopy')
  return (
    <div className="space-y-1 text-sm [overflow-wrap:anywhere] whitespace-pre-wrap">
      <p className="font-medium">{t('action.' + value.action)}</p>
      <p>{value.reason}</p>
      {!!value.fields.length && (
        <p>
          {t('change')} {value.fields.map((k) => t('field.' + k)).join(' / ')}
        </p>
      )}
      {value.materials && (
        <p>
          {t('allowed')} {value.materials}
        </p>
      )}
    </div>
  )
}

export function ReviewFacts({ value }: { value: Snapshot }): React.JSX.Element {
  const t = useTranslations('contributionCopy')
  const f = useFormatter()
  return (
    <section className="min-w-0 space-y-3 text-sm [overflow-wrap:anywhere]">
      <h3 className="font-semibold">{t('review')}</h3>
      <p>{t('permission.' + value.permission)}</p>
      <p className="whitespace-pre-wrap">{value.evidence}</p>
      {!value.disclosure.signature && <p>{t('anonymous')}</p>}
      {!value.disclosure.attachment && <p>{t('noFile')}</p>}
      <div className="bg-muted space-y-1 rounded-md p-3 text-xs">
        <p>{t('edition', { version: value.version })}</p>
        <p className="font-mono">SHA-256 {value.sha256}</p>
        <p>{t('fingerprint')}</p>
        <p className="font-mono">{value.digest}</p>
      </div>
      {value.missing.length > 0 && (
        <ul role="alert" className="text-destructive list-disc space-y-1 pl-5">
          {value.missing.map((item) => (
            <li key={item}>{t('missing.' + item)}</li>
          ))}
        </ul>
      )}
      {value.advice.map((op) => (
        <section key={op.submission} className="space-y-2 border-t pt-3">
          <p>
            {t('reviewed', { version: op.version, revision: op.submission })} ·{' '}
            {f.dateTime(new Date(op.at), { dateStyle: 'medium', timeStyle: 'short' })}
          </p>
          <OpinionText value={op} />
        </section>
      ))}
    </section>
  )
}

export function SubmittedCopies({
  value,
  children,
}: {
  value: Snapshot
  children?: ReactNode
}): React.JSX.Element {
  const t = useTranslations('contributionCopy')
  const prior = value.previous
  return (
    <div className="grid min-w-0 gap-3">
      <p className="text-sm font-medium">{t('current', { version: value.version })}</p>
      <ReaderCopy value={value} attachment={children} />
      {prior && (
        <div className="space-y-2 border-t pt-3">
          <p className="text-sm font-medium">{t('previous', { version: prior.version })}</p>
          <p className="font-mono text-xs break-all">SHA-256 {prior.sha256}</p>
          <ReaderCopy value={prior} />
        </div>
      )}
    </div>
  )
}
