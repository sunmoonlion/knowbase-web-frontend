'use client'

import { useQuery } from '@tanstack/react-query'
import { useLocale, useTranslations } from 'next-intl'
import { useEffect, useState } from 'react'
import { z } from 'zod'
import { Link } from '@/i18n/navigation'
import { ApiClientError, requestJson } from '@/lib/common/api-client'

const id = z.uuid()
const count = z.number().int().nonnegative()
const date = z.iso.datetime({ offset: true })
const progress = z.strictObject({
  actor_id: id,
  result: z
    .strictObject({
      event: id,
      source: z.enum(['demand', 'subscription']),
      subject: id,
      version: count.positive(),
      window: id.nullable(),
      edition: count.positive().nullable(),
      state: z.enum(['queued', 'received', 'superseded', 'history']),
      subscription: z
        .enum(['active', 'paused', 'expired', 'disabled', 'cancelled', 'changed'])
        .nullable(),
      checked: date,
      finished: date.nullable(),
      found: count,
      limited: count,
      demand: id.nullable(),
      status: z
        .enum([
          'accepted',
          'fetching',
          'ready',
          'partial',
          'failed',
          'unsatisfiable',
          'cancelled',
          'timeout',
        ])
        .nullable(),
      total: count,
      ready: count,
    })
    .refine(
      (r) =>
        r.ready <= r.total &&
        !!r.demand === !!r.status &&
        (r.source === 'demand'
          ? r.subject === r.demand && !r.window && !r.edition && !r.finished && !r.subscription
          : !!(r.window && r.finished && r.subscription && (r.edition || r.state === 'history'))),
    ),
})
const action = 'inline-flex min-h-11 items-center rounded-lg border px-4 text-sm font-medium'
export function SupplyResult({ owner, event }: { owner: string; event?: string }) {
  const t = useTranslations('supply')
  const locale = useLocale()
  const [offline, disable] = useState(false)
  const { data, isFetching, isPending, isPaused, error, refetch } = useQuery({
    queryKey: ['library', 'supply', owner, event],
    enabled: !!event,
    staleTime: 0,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
    queryFn: async ({ signal }) => {
      const value = progress.parse(
        await requestJson('/api/web/v1/library/supply-results/' + event, {
          signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]),
        }),
      )
      if (value.actor_id !== owner || value.result.event !== event) throw Error('supply_mismatch')
      return value.result
    },
  })
  useEffect(() => {
    const stop = () => disable(true)
    const resume = () => {
      if (event) void refetch()
      disable(false)
    }
    window.addEventListener('offline', stop)
    window.addEventListener('online', resume)
    window.addEventListener('pageshow', resume)
    return () => {
      window.removeEventListener('offline', stop)
      window.removeEventListener('online', resume)
      window.removeEventListener('pageshow', resume)
    }
  }, [refetch, event])
  const unavailable =
    !event || (error instanceof ApiClientError && [401, 403, 404].includes(error.status))
  const stamp = (s: string) => new Date(s).toLocaleString(locale)
  return (
    <section
      aria-labelledby="supply-title"
      className="mx-auto w-full max-w-2xl space-y-5 px-5 py-8"
    >
      <h1 id="supply-title" className="text-xl font-semibold">
        {t('title')}
      </h1>
      {unavailable ? (
        <p role="alert">{t('gone')}</p>
      ) : error || isPaused || offline ? (
        <p role="alert">{t('unverified')}</p>
      ) : isFetching || isPending ? (
        <p role="status">{t('checking')}</p>
      ) : (
        data && (
          <>
            <p className="text-muted-foreground text-sm">
              {t('checked', { time: stamp(data.checked) })}
            </p>
            {data.window && data.subscription && data.finished && (
              <article className="space-y-3 rounded-xl border p-4">
                <h2 className="font-semibold">{t('round')}</h2>
                <p className="break-all">{t('order', { id: data.subject })}</p>
                <p className="break-all">{t('window', { id: data.window })}</p>
                <p>{data.edition ? t('edition', { n: data.edition }) : t('noEdition')}</p>
                <p>{t('finished', { time: stamp(data.finished) })}</p>
                <p>{t('found', { n: data.found, limited: data.limited })}</p>
                <p>{t('current', { state: t(data.subscription) })}</p>
                {data.edition && data.subscription !== 'changed' && (
                  <Link
                    className={action}
                    href={
                      '/subscriptions?subscription=' + data.subject + '&revision=' + data.edition
                    }
                  >
                    {t('open')}
                  </Link>
                )}
              </article>
            )}
            {data.demand && data.status ? (
              <article className="space-y-2 rounded-xl border p-4">
                <h2 className="font-semibold">{t('request')}</h2>
                <p className="break-all">{data.demand}</p>
                <p>{t(data.status)}</p>
                <p>{t('items', { n: data.ready, total: data.total })}</p>
              </article>
            ) : (
              <p>{t('noDemand')}</p>
            )}
            <p className="bg-muted rounded-lg p-4 text-sm">{t(data.state)}</p>
          </>
        )
      )}
      <div className="flex flex-wrap gap-3">
        {event && (
          <button
            type="button"
            className={action}
            disabled={isFetching}
            onClick={() => void refetch()}
          >
            {t('refresh')}
          </button>
        )}
        <Link className={action} href="/subscriptions">
          {t('list')}
        </Link>
      </div>
    </section>
  )
}
