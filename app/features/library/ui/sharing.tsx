'use client'

import { skipToken, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { useTranslations, useFormatter } from 'next-intl'
import { Button } from '@/components/ui/button'
import { Link } from '@/i18n/navigation'
import type { Decision, Detail, Preview, Receipt } from '@/contracts/sharing'
import { ApiClientError } from '@/lib/common/api-client'
import { keys } from '../api/library'
import { lookupShare, saveShare, useShare, useShareOffer } from '../api/sharing'
import { paths, remember } from '../model/library'
import { ShareDecision, ShareEffects, ShareScope } from './share-decision'
import { ShareReader } from './share-reader'
import { useShareExpiry } from './share-expiry'

type Target = {
  material: string | null
  version: number | null
  authorization: string | null
  received: boolean
  operation: string | null
  csrfToken: string
}
type Editor = { csrfToken: string; submit: (request: Decision, p: Preview) => Promise<boolean> }

export function SharePanel({
  material,
  version,
  received,
  authorization,
  operation,
  csrfToken,
}: Target): React.JSX.Element | null {
  const t = useTranslations('library.sharing')
  const format = useFormatter()
  const client = useQueryClient()
  const lock = useRef(false)
  const [busy, setBusy] = useState(false)
  const [id, setId] = useState(operation)
  const [receipt, setReceipt] = useState<Receipt>()
  const lookup = useQuery({
    queryKey: [...keys.all, 'shareReceipt', id],
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
    enabled: !!id && !busy && !receipt,
    queryFn: id ? () => lookupShare(id) : skipToken,
  })
  const saved = receipt ?? lookup.data
  useEffect(() => {
    if (saved) {
      void client.invalidateQueries({ queryKey: [...keys.all, 'authorizations'] })
      void client.invalidateQueries({ queryKey: [...keys.all, 'sharing'] })
    }
  }, [saved, client])
  async function submit(request: Decision, preview: Preview): Promise<boolean> {
    if (id || lock.current) return false
    lock.current = true
    const op = crypto.randomUUID()
    remember('shareOperation', op)
    setBusy(true)
    setId(op)
    try {
      setReceipt(await saveShare(op, request, preview, csrfToken))
    } catch (err) {
      if (err instanceof ApiClientError && [400, 401, 403, 404, 409, 422].includes(err.status)) {
        remember('shareOperation', null)
        setId(null)
        if ([401, 403, 404, 409].includes(err.status))
          void client.invalidateQueries({ queryKey: [...keys.all, 'sharing'] })
        return false
      }
      // A lost or unverified reply stays bound to this operation. Only GET may follow.
    } finally {
      setBusy(false)
      lock.current = false
    }
    return true
  }
  const edit = { csrfToken, submit }
  if (id && !busy) {
    return (
      <div className="space-y-3">
        <section className="space-y-2 rounded-lg border p-4 text-sm">
          <p className="text-muted-foreground text-xs">
            {t('operation')} {id}
          </p>
          {saved ? (
            <>
              <h3 role="status" className="font-medium">
                {t('done.' + saved.action)} ·{' '}
                {format.dateTime(new Date(saved.at), { dateStyle: 'medium', timeStyle: 'medium' })}
              </h3>
              <p>{t('proof', { id: saved.authorization, revision: saved.revision })}</p>
              {saved.terms && <ShareScope terms={saved.terms} />}
              <ShareEffects impact={saved.impact} />
              <Link
                className="inline-flex min-h-11 items-center underline"
                onClick={() => {
                  if (authorization === saved.authorization) {
                    setReceipt(undefined)
                    setId(null)
                  }
                }}
                href={
                  paths.consents +
                  '?view=issued&kind=sharing&authorization_id=' +
                  saved.authorization
                }
              >
                {t('manage')}
              </Link>
            </>
          ) : (
            <>
              <p role="status">{t(lookup.isFetching ? 'checking' : 'uncertain')}</p>
              <Button
                type="button"
                variant="outline"
                disabled={lookup.isFetching}
                onClick={() => void lookup.refetch()}
              >
                {t('lookup')}
              </Button>
            </>
          )}
        </section>
        {saved && (
          <Current {...edit} authorization={saved.authorization} received={false} proof={saved} />
        )}
      </div>
    )
  }
  if (authorization) return <Current {...edit} authorization={authorization} received={received} />
  if (material && version && !received)
    return <Offer {...edit} material={material} version={version} />
  return null
}

function Unavailable({ retry }: { retry: () => void }): React.JSX.Element {
  const t = useTranslations('library.sharing')
  return (
    <div className="space-y-2">
      <p role="alert">{t('unverified')}</p>
      <Button type="button" variant="outline" onClick={retry}>
        {t('refresh')}
      </Button>
    </div>
  )
}

function Offer({
  material,
  version,
  ...editor
}: Editor & { material: string; version: number }): React.JSX.Element {
  const t = useTranslations('library.sharing')
  const q = useShareOffer(material, version)
  if (q.isPending) return <p role="status">{t('checking')}</p>
  if (q.isError) return <Unavailable retry={() => void q.refetch()} />
  return (
    <section className="space-y-3 rounded-lg border p-4 text-sm">
      <h3 className="font-medium">
        {t('send')} · {q.data.title} · v{version}
      </h3>
      <ShareDecision key={q.data.source.holding} action="share" basis={q.data} {...editor} />
      <Link
        href={paths.library(null, material, version)}
        className="inline-flex min-h-11 items-center underline"
      >
        {t('return')}
      </Link>
    </section>
  )
}

function Current({
  authorization,
  received,
  proof,
  ...editor
}: Editor & { authorization: string; received: boolean; proof?: Receipt }): React.JSX.Element {
  const t = useTranslations('library.sharing')
  const states = useTranslations('library.authorizations.states')
  const q = useShare(authorization, received ? 'received' : 'issued')
  const d = q.data
  const expired = useShareExpiry(d?.state === 'active' ? d.terms?.until : null)
  function refresh(): void {
    void q.refetch()
  }
  if (q.isPending) return <p role="status">{t('checking')}</p>
  if (q.isError || !d || (proof && proof.revision > d.revision))
    return <Unavailable retry={refresh} />
  const inactive = d.state === 'ended' || d.state === 'expired' || expired
  return (
    <section className="min-w-0 space-y-3 rounded-lg border p-4 text-sm">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-medium">
          {t('current')} · {states(expired ? 'expired' : d.state)}
        </h3>
        <Button type="button" variant="outline" disabled={q.isFetching} onClick={refresh}>
          {t('refresh')}
        </Button>
      </header>
      <p className="text-muted-foreground text-xs">
        {t('proof', { id: authorization, revision: d.revision })}
      </p>
      {!expired && d.title && (
        <p className="font-medium">
          {d.title} · v{d.version}
        </p>
      )}
      {d.recipient && (
        <p>
          {t('account')} · <bdi>{d.recipient}</bdi>
        </p>
      )}
      {d.notice && <p role="status">{t('notice.' + d.notice)}</p>}
      {!proof && d.latest && (
        <Link
          className="inline-flex min-h-11 items-center underline"
          href={paths.consents + '?view=issued&shareOperation=' + d.latest}
        >
          {t('last')}
        </Link>
      )}
      {inactive ? (
        <p>{t('inactive')}</p>
      ) : (
        <>
          {d.terms && <ShareScope terms={d.terms} pins={d.pins} />}
          {d.state === 'unverified' || d.terms?.readings.length !== d.available.length ? (
            <p role="alert">{t('partial')}</p>
          ) : null}
          {!proof && (
            <Actions
              key={[d.revision, ...d.available].join()}
              detail={d}
              refresh={refresh}
              {...editor}
            />
          )}
        </>
      )}
    </section>
  )
}

function Actions({
  detail: d,
  refresh,
  ...editor
}: Editor & { detail: Detail; refresh: () => void }): React.JSX.Element {
  const [action, select] = useState<Decision['action']>()
  const t = useTranslations('library.sharing')
  const received = d.direction === 'received'
  if (action)
    return <ShareDecision {...editor} basis={d} action={action} cancel={() => select(undefined)} />
  return (
    <>
      {received && d.state === 'active' && (
        <ShareReader detail={d} csrfToken={editor.csrfToken} refresh={refresh} />
      )}
      <div className="flex flex-wrap gap-2">
        {received ? (
          d.state === 'active' &&
          d.terms?.onward && (
            <Button type="button" variant="outline" onClick={() => select('share')}>
              {t('onward')}
            </Button>
          )
        ) : (
          <>
            {d.state === 'active' && (
              <Button type="button" variant="outline" onClick={() => select('narrow')}>
                {t('narrow')}
              </Button>
            )}
            <Button type="button" variant="destructive" onClick={() => select('withdraw')}>
              {t('withdraw')}
            </Button>
          </>
        )}
      </div>
    </>
  )
}
