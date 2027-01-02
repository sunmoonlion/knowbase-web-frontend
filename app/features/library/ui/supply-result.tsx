'use client'

import { AskAbout } from '@/components/platform/hall-link'

import { useQuery } from '@tanstack/react-query'
import { useLocale, useTranslations } from 'next-intl'
import { useEffect, useState } from 'react'
import { z } from 'zod'
import { paths } from '../model/library'
import { Link } from '@/i18n/navigation'
import { ApiClientError, requestJson } from '@/lib/common/api-client'

const id = z.uuid()
const count = z.number().int().nonnegative()
const date = z.iso.datetime({ offset: true })
const status = z.enum([
  'accepted',
  'fetching',
  'ready',
  'partial',
  'failed',
  'unsatisfiable',
  'cancelled',
  'timeout',
])
const kind = z.enum(['pages', 'text', 'table'])
const reading = z.strictObject({
  state: z.enum(['missing', 'checking', 'ready', 'review', 'failed', 'withdrawn', 'unsupported']),
  rule: z.string().nullable(),
  rendition_no: count.positive().nullable(),
  reason: z.enum(['evidence', 'balance', 'mapping', 'fields', 'source']).nullable(),
  missing: z.array(z.string()),
})
const line = z.strictObject({
  item: id,
  status,
  requested: z.array(z.union([kind, z.literal('original')])).min(1),
  issue: z.enum(['unverified', 'returned', 'incomplete']).nullable(),
  materials: z.array(
    z.strictObject({
      material_id: id,
      version_no: count.positive(),
      readings: z.partialRecord(kind, reading),
    }),
  ),
})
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
      status: status.nullable(),
      lines: z.array(line),
    })
    .refine(
      (r) =>
        !!r.lines.length === !!r.demand &&
        !!r.demand === !!r.status &&
        (r.source === 'demand'
          ? r.subject === r.demand && !r.window && !r.edition && !r.finished && !r.subscription
          : !!(r.window && r.finished && r.subscription && (r.edition || r.state === 'history'))),
    ),
})
const action = 'inline-flex min-h-11 items-center rounded-lg border px-4 text-sm font-medium'
function Delivery({
  item,
  live,
  event,
}: {
  item: z.infer<typeof line>
  live: boolean
  event: string
}): React.JSX.Element {
  const t = useTranslations('supply')
  const labels = useTranslations('library.readings')
  return (
    <li className="space-y-2 border-t pt-3 text-sm [overflow-wrap:anywhere]">
      <p className="font-medium">{t('line', { id: item.item, status: t(item.status) })}</p>
      <p>
        {t('asked', {
          list: item.requested
            .map((k) => (k === 'original' ? t('original') : labels(k)))
            .join(' · '),
        })}
      </p>
      {item.issue && <p>{t(`issue.${item.issue}`)}</p>}
      {live && <AskAbout place={{ page: `supply/${event}`, selectors: { line: item.item } }} />}
      {item.materials.map((part, i) => (
        <div className="bg-muted space-y-1 rounded-lg p-3" key={i}>
          <p>{t('copy', { id: part.material_id, n: part.version_no })}</p>
          {kind.options.map((k) => {
            const r = part.readings[k]
            if (!r) return null
            return (
              <div key={k} className="border-t py-1">
                <p>
                  {labels(k)} · {t(`reading.${r.state}`)}
                </p>
                {r.rule && (
                  <p className="text-muted-foreground">
                    {r.rendition_no
                      ? t('output', { rule: r.rule, n: r.rendition_no })
                      : t('rule', { rule: r.rule })}
                  </p>
                )}
                {r.reason && <p>{t(`reason.${r.reason}`, { fields: r.missing.join(' · ') })}</p>}
              </div>
            )
          })}
          {live && (
            <Link className={action} href={paths.library(null, part.material_id, part.version_no)}>
              {t('view', { n: part.version_no })}
            </Link>
          )}
        </div>
      ))}
    </li>
  )
}
export function SupplyResult({
  owner,
  event,
  selected,
}: {
  owner: string
  event?: string
  selected?: string
}): React.JSX.Element {
  const t = useTranslations('supply')
  const locale = useLocale()
  const [offline, disable] = useState(false)
  const {
    data: reply,
    isFetching,
    isPending,
    isPaused,
    error,
    refetch,
  } = useQuery({
    queryKey: ['library', 'supply', owner, event],
    enabled: !!event,
    staleTime: 0,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
    queryFn: async ({ signal }) => {
      try {
        const value = progress.safeParse(
          await requestJson('/api/web/v1/library/supply-results/' + event, {
            signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]),
          }),
        )
        if (!value.success || value.data.actor_id !== owner || value.data.result.event !== event)
          return 'invalid' as const
        return value.data.result
      } catch (cause) {
        if (cause instanceof ApiClientError && cause.status < 500) {
          return [401, 403, 404].includes(cause.status) ? ('gone' as const) : ('invalid' as const)
        }
        throw cause
      }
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
  const unavailable = !event || reply === 'gone'
  const data = typeof reply === 'object' ? reply : null
  const stale = Boolean(error || isPaused || offline || reply === 'invalid')
  const live = !stale && !isFetching
  const visible = data?.lines.filter((item) => !selected || item.item === selected) ?? []
  const stamp = (s: string): string => new Date(s).toLocaleString(locale)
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
      ) : stale ? (
        <p role="alert">{t('unverified')}</p>
      ) : isFetching || isPending ? (
        <p role="status">{t('checking')}</p>
      ) : null}
      {data && (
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
              {live && data.edition && data.subscription !== 'changed' && (
                <Link
                  className={action}
                  href={'/subscriptions?subscription=' + data.subject + '&revision=' + data.edition}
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
              <p>
                {t('items', {
                  n: data.lines.filter((x) => x.status === 'ready').length,
                  total: data.lines.length,
                })}
              </p>
              <p className="text-muted-foreground text-sm">{t('historyHint')}</p>
              {selected && (
                <div className="flex flex-wrap items-center gap-2">
                  <p role={visible.length ? 'status' : 'alert'}>
                    {t(visible.length ? 'selected' : 'missingLine')}
                  </p>
                  <Link className={action} href={`/supply/${data.event}`}>
                    {t('allLines')}
                  </Link>
                </div>
              )}
              <ul className="space-y-3">
                {visible.map((item) => (
                  <Delivery event={data.event} item={item} live={live} key={item.item} />
                ))}
              </ul>
            </article>
          ) : (
            <p>{t('noDemand')}</p>
          )}
          <p className="bg-muted rounded-lg p-4 text-sm">{t(data.state)}</p>
        </>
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
