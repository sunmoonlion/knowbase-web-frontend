'use client'

import { useFormatter, useTranslations } from 'next-intl'
import { useState, useRef, useEffect } from 'react'
import type { PlatformPreview } from '@/contracts/library'
import { ApiClientError } from '@/lib/common/api-client'
import { useSearchParams } from 'next/navigation'
import { DecisionPreview, DecisionReceipt } from './platform-decision'

import { Button } from '@/components/ui/button'
import { Link } from '@/i18n/navigation'

import {
  useEntries,
  useLibraryActions,
  usePlatformConsents,
  usePlatformDecisions,
  useSubscriptions,
} from '../api/library'
import { paths } from '../model/library'
import { ErrorNote } from './error-note'
import { ReadReceipts } from './read-receipts'

// 给平台的授权（0044 第 2.6 节）：knowlab 平台孵化、平台测试、交付审核、自助重跑时留下的，
// 本地撤回生效与工坊确认分开显示。
export function ConsentsPanel({ csrfToken }: { csrfToken: string }) {
  const t = useTranslations('library.consents')
  const format = useFormatter()
  const consents = usePlatformConsents()
  const subscriptions = useSubscriptions()
  const entries = useEntries()
  const actions = useLibraryActions(csrfToken)
  const { pending, preview, withdraw, lookup } = usePlatformDecisions(csrfToken)
  const search = useSearchParams()
  const [prior, setPrior] = useState<PlatformPreview>()
  const [unverified, setUnverified] = useState<string | null>(() => search.get('withdrawal'))
  const currentId = useRef(unverified)
  const { mutate: find } = lookup
  const saved =
    (lookup.data?.operation_id === unverified ? lookup.data : undefined) ?? withdraw.data
  const unknown = !saved && !withdraw.isPending ? unverified : null
  useEffect(() => {
    if (unknown && lookup.isIdle) find(unknown)
  }, [unknown, lookup.isIdle, find])
  const remember = (id: string | null) => {
    currentId.current = id
    const url = new URL(window.location.href)
    if (id) url.searchParams.set('withdrawal', id)
    else url.searchParams.delete('withdrawal')
    window.history.replaceState(window.history.state, '', url)
    setUnverified(id)
  }
  const confirm = () => {
    if (currentId.current || !preview.data || withdraw.isPending) return
    const operationId = crypto.randomUUID()
    remember(operationId)
    withdraw.mutate(
      { current: preview.data, operationId },
      {
        onError: (err) => {
          if (
            err instanceof ApiClientError &&
            err.status >= 400 &&
            err.status < 500 &&
            err.status !== 408
          ) {
            remember(null)
            setPrior(err.problem.code === 'preview_changed' ? preview.data : undefined)
            preview.reset()
            void consents.refetch()
          }
        },
        onSuccess: () => {
          preview.reset()
          setPrior(undefined)
        },
      },
    )
  }
  const nameOf = (id: string | null) =>
    entries.data?.find((e) => e.material.material_id === id)?.material.name ?? id ?? '—'
  const when = (value: string) => format.dateTime(new Date(value), { dateStyle: 'medium' })

  return (
    <div className="space-y-8">
      <ReadReceipts owner={false} />
      <section className="space-y-3">
        <div>
          <h2 className="font-medium">{t('platformTitle')}</h2>
          <p className="text-muted-foreground text-xs">{t('platformHint')}</p>
        </div>
        {unknown && (
          <div className="space-y-2 text-sm [overflow-wrap:anywhere]" role="status">
            <p>{t('unverified', { operation: unknown })}</p>
            {lookup.isError && <p role="alert">{t('lookupFailed')}</p>}
            <Button disabled={lookup.isPending} onClick={() => find(unknown)}>
              {t('check')}
            </Button>
            {lookup.isError && (
              <Button
                variant="outline"
                onClick={() => {
                  remember(null)
                  preview.reset()
                  withdraw.reset()
                  lookup.reset()
                  void consents.refetch()
                }}
              >
                {t('backToList')}
              </Button>
            )}
          </div>
        )}
        {saved && (
          <DecisionReceipt
            receipt={saved}
            check={() => find(saved.operation_id)}
            checking={lookup.isPending}
          />
        )}
        {pending.data
          ?.filter((row) => row.operation_id !== saved?.operation_id)
          .map((row) => (
            <DecisionReceipt
              key={row.operation_id}
              receipt={row}
              check={() => {
                remember(row.operation_id)
                withdraw.reset()
                preview.reset()
                find(row.operation_id)
              }}
              checking={Boolean(unknown) || withdraw.isPending || lookup.isPending}
            />
          ))}
        <ErrorNote error={pending.error ?? (saved ? lookup.error : null)} />
        {consents.data && consents.data.length === 0 ? (
          <p className="text-muted-foreground text-sm">{t('platformNone')}</p>
        ) : null}
        <ul className="space-y-3">
          {(consents.data ?? []).map((c) => (
            <li
              key={`${c.app}:${c.kind}:${c.ref}`}
              className="min-w-0 space-y-2 rounded-lg border p-3 text-sm [overflow-wrap:anywhere]"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium">
                  {t.has(`kind.${c.kind}`) ? t(`kind.${c.kind}`) : c.kind} · {c.app} · {c.ref}
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="destructive"
                  disabled={
                    Boolean(unknown) || withdraw.isPending || preview.isPending || lookup.isPending
                  }
                  onClick={() => {
                    if (saved) {
                      remember(null)
                      lookup.reset()
                    }
                    withdraw.reset()
                    preview.mutate(c)
                  }}
                >
                  {t('preview')}
                </Button>
              </div>
              <p className="text-muted-foreground text-xs">
                {t('since', { date: when(c.created_at) })}
                {' · '}
                {c.until ? t('until', { date: when(c.until) }) : t('untilProcess')}
                {' · '}
                {t('operatorReads', { count: c.operator_reads })}
              </p>
              <ul className="list-disc pl-5 text-xs">
                {c.items.map((item) => (
                  <li key={`${item.material_id}-${item.version_no}`}>
                    {item.material_id ? (
                      <Link href={paths.library(null, item.material_id)} className="underline">
                        {nameOf(item.material_id)}
                      </Link>
                    ) : (
                      '—'
                    )}
                    {item.version_no ? ` v${item.version_no}` : null}
                  </li>
                ))}
              </ul>
              {preview.data &&
                preview.data.app === c.app &&
                preview.data.kind === c.kind &&
                preview.data.ref === c.ref &&
                !unknown &&
                !saved && (
                  <DecisionPreview
                    current={preview.data}
                    prior={
                      prior?.app === c.app && prior.kind === c.kind && prior.ref === c.ref
                        ? prior
                        : undefined
                    }
                    nameOf={nameOf}
                    confirm={confirm}
                    cancel={preview.reset}
                    busy={withdraw.isPending}
                  />
                )}
            </li>
          ))}
        </ul>
        <ErrorNote
          error={consents.error ?? preview.error ?? (!unverified ? withdraw.error : null)}
        />
      </section>

      <section className="space-y-3">
        <div>
          <h2 className="font-medium">{t('subscriptionTitle')}</h2>
          <p className="text-muted-foreground text-xs">{t('subscriptionHint')}</p>
        </div>
        {subscriptions.data && subscriptions.data.length === 0 ? (
          <p className="text-muted-foreground text-sm">{t('subscriptionNone')}</p>
        ) : null}
        <ul className="space-y-3">
          {(subscriptions.data ?? []).map((s) => (
            <li
              key={`${s.subscription_id}@${s.revision}`}
              className="space-y-1 rounded-lg border p-3 text-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium">
                  {s.purpose}{' '}
                  <span className="text-muted-foreground text-xs">
                    {t('revision', { revision: s.revision })}
                  </span>
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="destructive"
                  disabled={actions.unsubscribe.isPending}
                  onClick={() => {
                    if (window.confirm(t('unsubscribeConfirm')))
                      actions.unsubscribe.mutate({ id: s.subscription_id, revision: s.revision })
                  }}
                >
                  {t('unsubscribe')}
                </Button>
              </div>
              <p className="text-muted-foreground text-xs">
                {t('range', { start: s.starts_on, end: s.ends_on })}
                {' · '}
                {t.has(`by.${s.by}`) ? t(`by.${s.by}`) : s.by}
              </p>
              <p className="text-xs break-all">
                {[...s.subjects, ...s.doc_types, ...s.urls, s.topic ?? '']
                  .filter(Boolean)
                  .join('、')}
              </p>
            </li>
          ))}
        </ul>
        <ErrorNote error={subscriptions.error ?? actions.unsubscribe.error} />
      </section>
    </div>
  )
}
