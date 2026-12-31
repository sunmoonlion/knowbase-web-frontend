'use client'

import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useFormatter, useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import type { ProcessingItem } from '@/contracts/library'
import { ApiClientError } from '@/lib/common/api-client'
import { keys, useProcessing } from '../api/library'
import { ErrorNote } from './error-note'

export function FailureReason({ reason }: { reason: string }) {
  const t = useTranslations('library.readings')
  switch (reason) {
    case 'report_not_recognized':
      return t('reportMissing')
    case 'no_text_found':
      return t('noText')
    case 'source_return':
      return t('sourceReturn')
    case 'unreadable':
      return t('unreadable')
    case 'no statements found':
      return t('noStatements')
    default:
      return reason
  }
}

type Lookup = { operation: string; item: ProcessingItem }

export function ProcessingPanel({
  id,
  version,
  csrfToken,
}: {
  id: string
  version: number
  csrfToken: string
}) {
  const t = useTranslations('library.readings')
  const fmt = useFormatter()
  const cache = useQueryClient()
  const { state, decision } = useProcessing(id, version)
  const [busy, setBusy] = useState(false)
  const [pending, setPending] = useState<Lookup | null>(null)
  const [receipt, setReceipt] = useState<ProcessingItem | null>(null)
  const [changed, setChanged] = useState(false)
  const denied =
    state.error instanceof ApiClientError && [401, 403, 404].includes(state.error.status)
  async function refresh() {
    const latest = await state.refetch()
    if (latest.isSuccess) {
      setReceipt(null)
      await cache.invalidateQueries({
        queryKey: [...keys.entry(id), 'renditions', version],
      })
    }
  }
  async function submit(target: Lookup, check = false) {
    if (busy) return
    const { operation, item } = target
    setBusy(true)
    setPending(target)
    setChanged(false)
    setReceipt(null)
    try {
      let result: ProcessingItem
      try {
        result = await decision(operation, item, check ? undefined : csrfToken)
      } catch (error) {
        if (check) return
        if (
          error instanceof ApiClientError &&
          [400, 401, 403, 404, 409, 422].includes(error.status)
        ) {
          setPending(null)
          setChanged(true)
          await refresh()
          return
        }
        result = await decision(operation, item)
      }
      setReceipt(result)
      if (item.can_withdraw && result.can_withdraw) return
      setPending(null)
      await refresh()
    } catch {
      // Keep the original operation available for read-only recovery.
    } finally {
      setBusy(false)
    }
  }
  if (denied) return <ErrorNote error={state.error} />
  return (
    <section className="bg-muted/50 space-y-2 rounded-md p-3 text-sm wrap-anywhere">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <strong>{t('processing.title')}</strong>
        <Button
          type="button"
          variant="outline"
          disabled={busy || state.isFetching}
          onClick={() => void refresh()}
        >
          {t('processing.refresh')}
        </Button>
      </div>
      {state.isPending && <p>{t('loading')}</p>}
      {state.isSuccess && !state.data.length && <p>{t('processing.none')}</p>}
      {state.isSuccess &&
        state.data.map((item) => (
          <div key={item.kind} className="space-y-1 border-t py-2">
            <p>
              {t(item.kind)} · {t(`processing.${item.status}`)} · {item.rule}
            </p>
            {item.updated_at && (
              <p>
                {fmt.dateTime(new Date(item.updated_at), {
                  dateStyle: 'short',
                  timeStyle: 'short',
                })}
              </p>
            )}
            {item.reason && (
              <p>
                <FailureReason reason={item.reason} />
              </p>
            )}
            {item.operation && (
              <p className="text-muted-foreground text-xs">
                {t('processing.receipt', { id: item.operation })}
              </p>
            )}
            {item.kind === 'table' && item.quote && <p>{t('processing.tableHint')}</p>}
            {((item.quote &&
              item.fee_minor === 0 &&
              ['available', 'failed'].includes(item.status)) ||
              (item.can_withdraw && item.operation)) && (
              <Button
                type="button"
                variant="outline"
                className="min-h-10 max-w-full whitespace-normal"
                disabled={busy || !!pending || state.isFetching}
                onClick={() =>
                  void submit({
                    operation: item.can_withdraw ? item.operation! : crypto.randomUUID(),
                    item,
                  })
                }
              >
                {t(
                  item.can_withdraw
                    ? 'processing.withdraw'
                    : item.status === 'failed'
                      ? 'processing.retry'
                      : 'processing.confirm',
                  { kind: t(item.kind) },
                )}
              </Button>
            )}
          </div>
        ))}
      {receipt && (
        <p role="status">
          {t('processing.receipt', { id: receipt.operation! })} ·{' '}
          {t(`processing.${receipt.status}`)}
        </p>
      )}
      {pending && (
        <div role="status">
          <p>
            {t('processing.unknown')} {pending.operation}
          </p>
          <Button type="button" disabled={busy} onClick={() => void submit(pending, true)}>
            {t('processing.lookup')}
          </Button>
        </div>
      )}
      {changed && <p role="alert">{t('processing.changed')}</p>}
      <ErrorNote error={state.error} />
    </section>
  )
}
