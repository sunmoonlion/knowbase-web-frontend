'use client'

import { useQuery } from '@tanstack/react-query'
import { useSearchParams } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { useState } from 'react'
import { z } from 'zod'
import { SubscriptionSummary, summary } from '@/components/platform/subscription-summary'
import { Link } from '@/i18n/navigation'
import { ApiClientError, requestJson } from '@/lib/common/api-client'
import { SubscriptionScope } from './subscription-scope'

const views = ['active', 'expiring', 'attention', 'history'] as const
const orders = z.strictObject({
  actor_id: z.uuid(),
  following: z.uuid().nullable(),
  items: z
    .array(
      summary
        .extend({ item_id: z.uuid(), version: z.number().int().positive() })
        .refine((r) => r.kind !== 'project'),
    )
    .max(10),
})
const touch =
  'inline-flex min-h-11 items-center rounded-md border px-3 text-sm aria-pressed:bg-foreground aria-pressed:text-background'
export function SubscriptionOrders({ owner, locale }: { owner: string; locale: string }) {
  const t = useTranslations('subscriptions')
  const search = useSearchParams()
  const item = search.get('subscription')
  const revision = search.get('revision')
  const detail = item !== null || revision !== null
  const valid =
    !detail ||
    (search.getAll('subscription').length === 1 &&
      search.getAll('revision').length === 1 &&
      z.uuid().safeParse(item).success &&
      /^[1-9][0-9]{0,8}$/.test(revision ?? ''))
  const [view, setView] = useState<(typeof views)[number]>('active')
  const [start, setStart] = useState<string>()
  const tail = detail
    ? '/' + item + '?revision=' + revision
    : '?view=' + view + (start ? '&start=' + start : '')
  const { data, isFetching, isPending, error, refetch } = useQuery({
    queryKey: ['library', 'orders', owner, tail],
    enabled: valid,
    staleTime: 0,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: 'always',
    queryFn: async ({ signal }) => {
      const result = orders.parse(
        await requestJson('/api/web/v1/library/subscription-orders' + tail, { signal }),
      )
      const first = result.items[0]
      if (
        result.actor_id !== owner ||
        (detail &&
          (result.items.length !== 1 ||
            result.following ||
            first.item_id !== item ||
            String(first.version) !== revision))
      )
        throw Error('order')
      return result
    },
  })
  return (
    <div className="space-y-6">
      <section aria-labelledby="orders" className="space-y-4">
        <h1 id="orders" className="text-xl font-semibold">
          {t('title')}
        </h1>
        <div className="flex flex-wrap gap-2">
          {detail ? (
            <Link className={touch} href="/subscriptions">
              {t('list')}
            </Link>
          ) : (
            views.map((v) => (
              <button
                key={v}
                className={touch}
                aria-pressed={view === v}
                onClick={() => {
                  setView(v)
                  setStart(undefined)
                }}
              >
                {t('views.' + v)}
              </button>
            ))
          )}
          {valid && (
            <button
              className={touch}
              disabled={isFetching}
              onClick={() => (start && !detail ? setStart(undefined) : void refetch())}
            >
              {t(start && !detail ? 'first' : 'refresh')}
            </button>
          )}
        </div>
        {!valid ? (
          <p role="alert">{t('missing')}</p>
        ) : isPending || isFetching ? (
          <p role="status">{t('loading')}</p>
        ) : error ? (
          <p role="alert">
            {t(
              error instanceof ApiClientError && error.status === 409
                ? 'changed'
                : error instanceof ApiClientError && error.status === 404
                  ? 'missing'
                  : 'down',
            )}
          </p>
        ) : (
          <>
            {!data.items.length && <p role="status">{t('empty')}</p>}
            <ul className="divide-y">
              {data.items.map((row) => (
                <li
                  key={row.item_id}
                  className="flex flex-wrap items-center justify-between gap-3 py-4"
                >
                  <SubscriptionSummary item={row} locale={locale} />
                  {!detail && (
                    <Link
                      className={touch}
                      href={
                        '/subscriptions?subscription=' + row.item_id + '&revision=' + row.version
                      }
                    >
                      {t('inspect')}
                    </Link>
                  )}
                </li>
              ))}
            </ul>
            {data.following && (
              <button className={touch} onClick={() => setStart(data.following ?? undefined)}>
                {t('next')}
              </button>
            )}
          </>
        )}
      </section>
      {detail && <SubscriptionScope />}
    </div>
  )
}
