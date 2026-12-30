'use client'

import { useRef, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { useTranslations } from 'next-intl'
import type { DisplayReceipt, DisplayRequest } from '@/contracts/library'
import { Button } from '@/components/ui/button'
import { libraryLocation } from '@/lib/library-location'
import { ApiClientError } from '@/lib/common/api-client'
import { useDisplayChange, useDisplayReceipt } from '../api/library'
import { DISPLAY_APPS } from '../model/library'
import { ErrorNote } from './error-note'

type Row = DisplayRequest['targets'][number] & { name: string }

function remember(operation: string | null) {
  const url = new URL(window.location.href)
  if (operation) url.searchParams.set('displayOperation', operation)
  else url.searchParams.delete('displayOperation')
  window.history.replaceState(window.history.state, '', url)
}

function Result({ receipt }: { receipt: DisplayReceipt }) {
  const t = useTranslations('library.display')
  const current = receipt.preview
  return (
    <p role="status" className="text-xs [overflow-wrap:anywhere]">
      {t(current.request.visible ? 'added' : 'removed', {
        app: current.request.app,
        count: current.changes.length,
      })}
      {' · '}
      {t('receipt', { id: receipt.operation_id })}
    </p>
  )
}

export function ResumeDisplay({
  operation,
  onResume,
}: {
  operation?: string
  onResume?: () => void
}) {
  const search = useSearchParams()
  const [saved] = useState(() => libraryLocation(search)?.operation ?? null)
  const id = operation ?? saved
  const t = useTranslations('library.display')
  const receipt = useDisplayReceipt(id)
  if (!id) return null
  if (receipt.data)
    return (
      <div>
        <Result receipt={receipt.data} />
        {onResume && (
          <Button type="button" variant="outline" onClick={onResume}>
            {t('resume')}
          </Button>
        )}
      </div>
    )
  return (
    <div role="status" className="space-y-1 text-xs [overflow-wrap:anywhere]">
      <p>{t('unverified', { id })}</p>
      <Button
        type="button"
        variant="outline"
        disabled={receipt.isFetching}
        onClick={() => void receipt.refetch()}
      >
        {t('check')}
      </Button>
    </div>
  )
}

export function DisplayChange({
  rows,
  visibleTo,
  csrfToken,
}: {
  rows: Row[]
  visibleTo?: string[]
  csrfToken: string
}) {
  const t = useTranslations('library.display')
  const { preview, save } = useDisplayChange(csrfToken)
  const writing = useRef(false)
  const pending = preview.isPending || save.isPending
  const data = preview.data
  const uncertain =
    save.isError &&
    !(
      save.error instanceof ApiClientError &&
      [400, 401, 403, 404, 409, 422].includes(save.error.status)
    )
  const start = (app: DisplayRequest['app'], visible: boolean) => {
    save.reset()
    preview.mutate({
      app,
      visible,
      targets: rows.map(({ material_id, version_no }) => ({ material_id, version_no })),
    })
  }
  const confirm = () => {
    if (!data || pending || writing.current || !data.changes.length) return
    const operation = crypto.randomUUID()
    remember(operation)
    writing.current = true
    save.mutate(
      { operation, current: data },
      {
        onSettled: (_result, err) => {
          writing.current = false
          if (err instanceof ApiClientError && [400, 401, 403, 404, 409, 422].includes(err.status))
            remember(null)
          preview.reset()
        },
      },
    )
  }
  if (uncertain)
    return (
      <ResumeDisplay
        operation={save.variables.operation}
        onResume={() => {
          remember(null)
          save.reset()
        }}
      />
    )
  return (
    <div className="min-w-0 space-y-2 text-sm [overflow-wrap:anywhere]">
      <div className="flex flex-wrap gap-2">
        {DISPLAY_APPS.flatMap((app) =>
          (visibleTo ? [!visibleTo.includes(app)] : [true, false]).map((visible) => (
            <Button
              key={app + visible}
              type="button"
              size="sm"
              disabled={pending || rows.length > 200}
              variant={visible ? 'outline' : 'secondary'}
              onClick={() => start(app, visible)}
            >
              {t(visible ? 'toApp' : 'hide', { app })}
            </Button>
          )),
        )}
      </div>
      {rows.length > 200 && <p role="alert">{t('limit')}</p>}
      {data && (
        <div className="bg-muted/50 space-y-2 rounded-md border p-3">
          <p className="font-medium">
            {t(data.request.visible ? 'previewShow' : 'previewHide', {
              app: data.request.app,
              count: data.changes.length,
            })}
          </p>
          <ul className="max-h-52 list-disc overflow-auto pl-4">
            {data.changes.map((pin) => (
              <li key={pin.material_id + ':' + pin.version_no}>
                {rows.find((row) => row.material_id === pin.material_id)?.name ?? pin.material_id} ·
                v{pin.version_no}
              </li>
            ))}
          </ul>
          <p>{t('effect')}</p>
          {data.request.app === 'knowbench' && data.request.visible && <p>{t('knowbenchHint')}</p>}
          {data.unchanged_grants.length > 0 && (
            <div>
              <p>{t('independent')}</p>
              {data.unchanged_grants.map((grant) => (
                <p className="text-xs" key={grant.grant_id}>
                  {grant.executor_app} · {grant.ref} ·{' '}
                  {t('grantRevision', { revision: grant.revision })}
                </p>
              ))}
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={() => preview.reset()}
            >
              {t('cancel')}
            </Button>
            {data.changes.length > 0 && (
              <Button type="button" disabled={pending} onClick={confirm}>
                {t('confirm')}
              </Button>
            )}
          </div>
        </div>
      )}
      <ErrorNote error={preview.error ?? save.error} />
      {save.data && <Result receipt={save.data} />}
    </div>
  )
}
