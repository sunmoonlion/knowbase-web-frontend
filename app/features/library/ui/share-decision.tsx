'use client'

import { useRef, useState } from 'react'
import { useFormatter, useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { Decision, Detail, Offer, Preview, Reading, Terms } from '@/contracts/sharing'
import { previewShare } from '../api/sharing'

export function ShareScope({
  terms,
  pins,
}: {
  terms: Terms
  pins?: Preview['pins']
}): React.JSX.Element {
  const t = useTranslations('library.sharing'),
    name = useTranslations('library.authorizations.terms')
  const format = useFormatter()
  return (
    <div className="space-y-1">
      <p>
        {terms.readings
          .map((k) => name(k) + (pins?.[k] ? ' v' + pins[k].revision : ''))
          .join(' · ')}
      </p>
      <p>
        {name(terms.use)} · {t(terms.onward ? 'permitted' : 'limited')}
      </p>
      <p>
        {t('expires', {
          date: format.dateTime(new Date(terms.until), { dateStyle: 'medium', timeStyle: 'long' }),
        })}
      </p>
    </div>
  )
}
export function ShareEffects({ impact: i }: { impact: Preview['impact'] }): React.JSX.Element {
  const t = useTranslations('library.sharing')
  return (
    <div className="space-y-1">
      <p>{t('counts', { branches: i.affected, reads: i.delivered, downloads: i.downloads })}</p>
      <p>{t(i.independent ? 'independent' : 'separate')}</p>
      <p>{t('copies')}</p>
    </div>
  )
}
function localMinute(iso: string): string {
  const d = new Date(iso)
  return new Date(d.getTime() - 60000 * d.getTimezoneOffset()).toISOString().slice(0, 16)
}
type Submit = (request: Decision, preview: Preview) => Promise<boolean>
type FormProps = {
  basis: Offer | Detail
  action: Decision['action']
  csrfToken: string
  submit: Submit
  cancel?: () => void
}

export function ShareDecision({
  basis,
  action,
  csrfToken,
  submit,
  cancel,
}: FormProps): React.JSX.Element {
  const t = useTranslations('library.sharing'),
    name = useTranslations('library.authorizations.terms')
  const own = 'source' in basis
  const upper = own ? null : basis.terms
  const source = own
    ? basis.source
    : { authorization: basis.authorization, revision: basis.revision }
  const version = own ? basis.source.version : basis.version
  const available = own ? basis.readings : basis.available
  const max = upper ? localMinute(upper.until) : ''
  const initial = available.find((k) => k !== 'original' || basis.original_readable)
  const [readings, setReadings] = useState<Reading[]>(
    action === 'narrow' ? available : initial ? [initial] : [],
  )
  const [recipient, setRecipient] = useState('')
  const [end, setEnd] = useState(max)
  const [onward, setOnward] = useState(action === 'narrow' && !!upper?.onward)
  const [download, setDownload] = useState(action === 'narrow' && upper?.use === 'download')
  const [checked, check] = useState<{ request: Decision; preview: Preview }>()
  const [agreed, agree] = useState(false)
  const [busy, setBusy] = useState(false),
    lock = useRef(false)
  const [error, setError] = useState(false)
  const withOriginal = readings.includes('original')
  const needDownload = withOriginal && !basis.original_readable
  const canDownload = !upper || upper.use === 'download'
  const ready =
    action === 'withdraw' ||
    (readings.length > 0 &&
      (!needDownload || download) &&
      !!end &&
      (action !== 'share' || !!recipient.trim()))
  async function review(): Promise<void> {
    if (lock.current || !ready) return
    lock.current = true
    setBusy(true)
    setError(false)
    try {
      const scope = (): Terms => ({
        readings,
        use: download && withOriginal ? 'download' : 'read',
        onward,
        until: max === end && upper ? upper.until : new Date(end).toISOString(),
      })
      let request: Decision
      if (action === 'share') {
        request = { action, recipient: recipient.trim(), source, terms: scope() }
      } else {
        if (!('authorization' in source)) throw new Error('Missing prior share')
        request =
          action === 'narrow' ? { action, ...source, terms: scope() } : { action, ...source }
      }
      const preview = await previewShare(request, version, csrfToken)
      check({ request, preview })
      agree(false)
    } catch {
      setError(true)
    } finally {
      lock.current = false
      setBusy(false)
    }
  }
  async function confirm(): Promise<void> {
    if (!checked || !agreed || lock.current) return
    lock.current = true
    setBusy(true)
    try {
      if (!(await submit(checked.request, checked.preview))) {
        check(undefined)
        agree(false)
        setError(true)
      }
    } finally {
      lock.current = false
      setBusy(false)
    }
  }
  if (checked) {
    const { preview: p } = checked
    return (
      <section className="space-y-3 rounded-md border p-3">
        <h4 className="font-medium">
          {t('preview.' + action)} · {p.title} · v{p.version}
        </h4>
        {p.recipient && (
          <p>
            {t('account')} · <bdi>{p.recipient}</bdi>
          </p>
        )}
        {p.previous && (
          <div>
            <strong>{t('previous')}</strong>
            <ShareScope terms={p.previous} />
          </div>
        )}
        {p.terms ? (
          <div>
            <strong>{t('after')}</strong>
            <ShareScope terms={p.terms} pins={p.pins} />
          </div>
        ) : (
          <p>{t('stop')}</p>
        )}
        <p>{t('personal')}</p>
        <ShareEffects impact={p.impact} />
        <label className="flex min-h-11 items-start gap-2">
          <input
            className="mt-1 size-4 shrink-0"
            type="checkbox"
            checked={agreed}
            onChange={(e) => agree(e.target.checked)}
          />
          {t(action === 'share' ? 'attest' : 'reviewed')}
        </label>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            disabled={busy || !agreed}
            variant={action === 'withdraw' ? 'destructive' : 'default'}
            onClick={() => void confirm()}
          >
            {t('confirm.' + action)}
          </Button>
          <Button type="button" disabled={busy} variant="outline" onClick={() => check(undefined)}>
            {t('back')}
          </Button>
        </div>
      </section>
    )
  }
  return (
    <form
      className="min-w-0 space-y-3"
      onSubmit={(e) => {
        e.preventDefault()
        void review()
      }}
    >
      {action !== 'withdraw' && (
        <fieldset disabled={busy} className="min-w-0 space-y-3">
          {action === 'share' && (
            <>
              <p className="text-muted-foreground text-xs">
                {t(own ? 'own' : 'prior')} ·{' '}
                {own ? basis.source.holding : basis.authorization + ' v' + basis.revision}
              </p>
              <label className="grid gap-1">
                {t('account')}
                <Input
                  required
                  maxLength={255}
                  autoComplete="off"
                  value={recipient}
                  onChange={(e) => setRecipient(e.target.value)}
                />
              </label>
            </>
          )}
          <fieldset className="flex flex-wrap gap-x-5">
            <legend>{t('readings')}</legend>
            {available.map((k) => (
              <label key={k} className="flex min-h-11 items-center gap-2">
                <input
                  type="checkbox"
                  className="size-4"
                  checked={readings.includes(k)}
                  onChange={(e) => {
                    setReadings(
                      e.target.checked ? [...readings, k] : readings.filter((i) => i !== k),
                    )
                    if (k === 'original') setDownload(false)
                  }}
                />
                {name(k)}
              </label>
            ))}
          </fieldset>
          <p>{t('personal')}</p>
          {canDownload && withOriginal && (
            <label className="flex min-h-11 items-center gap-2">
              <input
                type="checkbox"
                className="size-4"
                checked={download}
                onChange={(e) => setDownload(e.target.checked)}
              />
              {t('allowDownload')}
            </label>
          )}
          {needDownload && <p>{t('fileOnly')}</p>}
          {(!upper || upper.onward) && (
            <label className="flex min-h-11 items-center gap-2">
              <input
                type="checkbox"
                className="size-4"
                checked={onward}
                onChange={(e) => setOnward(e.target.checked)}
              />
              {t('allowOnward')}
            </label>
          )}
          <label className="grid min-w-0 gap-1">
            {t('until')}
            <Input
              className="max-w-full min-w-0"
              type="datetime-local"
              required
              max={max || undefined}
              value={end}
              onChange={(e) => setEnd(e.target.value)}
            />
          </label>
        </fieldset>
      )}
      {error && <p role="alert">{t('denied')}</p>}
      <div className="flex flex-wrap gap-2">
        <Button
          type="submit"
          disabled={busy || !ready}
          variant={action === 'withdraw' ? 'destructive' : 'default'}
        >
          {t('preview.' + action)}
        </Button>
        {cancel && (
          <Button type="button" disabled={busy} variant="outline" onClick={cancel}>
            {t('cancel')}
          </Button>
        )}
      </div>
    </form>
  )
}
