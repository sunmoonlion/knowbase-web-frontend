'use client'

import { useTranslations } from 'next-intl'
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { CrossAppLink } from '@/components/common/cross-app-link'
import { Button } from '@/components/ui/button'
import type { ReadingPage, ReadingReceipt, OfferInput } from '@/contracts/library'
import { ApiClientError } from '@/lib/common/api-client'
import { readingDecision } from '../api/library'
import { remember } from '../model/library'

const Offer = createContext<((input: OfferInput) => void) | null>(null)

// The receipt and withdrawal must survive leaving the reader or losing read access.
export function ReadingOffers({
  initial,
  csrfToken,
  children,
}: {
  initial: string | null
  csrfToken: string
  children: ReactNode
}) {
  const t = useTranslations('library.readingOffer')
  const [id, track] = useState(initial)
  const [row, show] = useState<ReadingReceipt | null>(null)
  const [busy, setBusy] = useState(false)
  const [rejected, reject] = useState(false)
  const [expired, expire] = useState(false)
  const panel = useRef<HTMLElement>(null)
  const lock = useRef(false)
  useEffect(() => {
    if (!row || row.withdrawn_at) return
    const timer = setTimeout(
      () => expire(true),
      Math.max(0, Date.parse(row.expires_at) - Date.now()),
    )
    return () => clearTimeout(timer)
  }, [row])
  function clear() {
    track(null)
    remember('readingOperation', null)
    show(null)
  }
  async function submit(action?: OfferInput | 'withdraw') {
    const creating = typeof action === 'object'
    if (lock.current || (creating ? !!id : !id)) return
    const operation = id ?? crypto.randomUUID()
    if (creating) {
      remember('readingOperation', operation)
      track(operation)
    }
    lock.current = true
    setBusy(true)
    reject(false)
    show(null)
    try {
      const result = await readingDecision(operation, csrfToken, action)
      expire(Date.parse(result.expires_at) <= Date.now())
      show(result)
    } catch (err) {
      if (
        creating &&
        err instanceof ApiClientError &&
        [400, 401, 403, 404, 422].includes(err.status)
      ) {
        clear()
        reject(true)
      }
    } finally {
      lock.current = false
      setBusy(false)
      requestAnimationFrame(() => panel.current?.scrollIntoView?.({ block: 'nearest' }))
    }
  }
  return (
    <Offer.Provider value={id || busy ? null : submit}>
      {(id || rejected) && (
        <section
          ref={panel}
          aria-label={t('receipt')}
          role="status"
          className="mb-3 space-y-2 rounded-lg border p-3 text-sm [overflow-wrap:anywhere]"
        >
          {rejected ? (
            <p>{t('invalid')}</p>
          ) : (
            <>
              <p>
                {t('receipt')} · {id}
              </p>
              {!busy &&
                (!row ? (
                  <>
                    <p>{t('unknown')}</p>
                    <Button type="button" onClick={() => void submit()}>
                      {t('lookup')}
                    </Button>
                  </>
                ) : row.withdrawn_at || expired ? (
                  <>
                    <p>{t(row.withdrawn_at ? 'withdrawn' : 'expired')}</p>
                    <Button type="button" variant="outline" onClick={clear}>
                      {t('close')}
                    </Button>
                  </>
                ) : (
                  <>
                    <p>{t('valid', { time: new Date(row.expires_at).toLocaleString() })}</p>
                    <div className="flex flex-wrap items-center gap-3">
                      <CrossAppLink
                        to="knowbench.reading"
                        values={{ reading: row.reference }}
                        className="underline"
                        fallback={<span>{t('offline')}</span>}
                      >
                        {t('open')}
                      </CrossAppLink>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => void submit('withdraw')}
                      >
                        {t('withdraw')}
                      </Button>
                    </div>
                  </>
                ))}
            </>
          )}
        </section>
      )}
      {children}
    </Offer.Provider>
  )
}

export function ReadingSelection({
  page,
  number,
  start,
  end,
  disabled,
}: {
  page: ReadingPage
  number: number
  start?: number
  end?: number
  disabled: boolean
}) {
  const t = useTranslations('library.readingOffer')
  const names = useTranslations('library.readings')
  const marks = useTranslations('library.marks')
  const row = page.rows.find((r) => r.number === number)
  if (!row || disabled) return null
  const preview =
    start === undefined
      ? row.values.join(' · ')
      : Array.from(row.values[0] ?? '')
          .slice(start, end)
          .join('')
  return (
    <ReadingAction
      target={{ read_id: page.read_id, number, start, end }}
      record={!!row.member}
      preview={preview}
    >
      <p>
        {t('preview')} · v{page.version_no} ·{' '}
        {page.rendition
          ? names(page.rendition.kind) + ' v' + page.rendition.rendition_no
          : marks('source')}{' '}
        · {t(page.kind, { number, sheet: page.sheet + 1 })} ·{' '}
        {t(start !== undefined ? 'range' : page.kind === 'pages' ? 'page' : 'row')}
      </p>
    </ReadingAction>
  )
}

export function ReadingAction({
  target,
  record,
  preview,
  children,
}: {
  target: Omit<OfferInput, 'purpose'>
  record: boolean
  preview: string
  children: ReactNode
}) {
  const t = useTranslations('library.readingOffer')
  const issue = useContext(Offer)
  const [purpose, setPurpose] = useState<OfferInput['purpose']>('chat')
  return (
    <details className="space-y-2 text-sm [overflow-wrap:anywhere]">
      <summary className="min-h-10 cursor-pointer py-2">
        {t(record ? 'citeMember' : 'title')}
      </summary>
      {children}
      <blockquote className="max-h-40 overflow-auto rounded border p-2 whitespace-pre-wrap">
        {preview}
      </blockquote>
      <p>{t('scope')}</p>
      <div className="flex flex-wrap items-center gap-2">
        <label>
          {t('purpose')}{' '}
          <select
            className="bg-background rounded border p-2"
            value={purpose}
            onChange={(e) => setPurpose(e.target.value as OfferInput['purpose'])}
          >
            {(['chat', 'work', 'expert'] as const).map((value) => (
              <option key={value} value={value}>
                {t(value)}
              </option>
            ))}
          </select>
        </label>
        <Button
          type="button"
          disabled={!issue || !preview.trim()}
          onClick={() => issue?.({ purpose, ...target })}
        >
          {t('issue')}
        </Button>
      </div>
    </details>
  )
}
