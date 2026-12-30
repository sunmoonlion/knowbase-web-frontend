'use client'

import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from 'react'
import { useSearchParams } from 'next/navigation'
import { useTranslations } from 'next-intl'
import type { DisplayPreview, DisplayReceipt, DisplayRequest } from '@/contracts/library'
import { Button } from '@/components/ui/button'
import { libraryLocation } from '@/lib/library-location'
import { ApiClientError } from '@/lib/common/api-client'
import { useDisplayPreview, useSaveDisplay, useDisplayReceipt } from '../api/library'
import { DISPLAY_APPS, remember } from '../model/library'
import { ErrorNote } from './error-note'

type Pin = DisplayRequest['targets'][number]
type Row = Pin & { name: string }
const keyOf = (pin: Pin) => pin.material_id + ':' + pin.version_no
const Submit = createContext<((data: DisplayPreview) => void) | null>(null)

function Versions({ data, rows }: { data: DisplayPreview | DisplayReceipt; rows: Row[] }) {
  const t = useTranslations('library.display')
  const byVersion = new Map(rows.map((row) => [keyOf(row), row.name]))
  return (
    <ol className="max-h-52 list-decimal overflow-auto pl-5">
      {data.request.targets.map((pin, i) => {
        const state = 'checks' in data ? data.checks[i].state : data.outcomes[i]
        return (
          <li key={keyOf(pin)}>
            {byVersion.get(keyOf(pin)) ?? t('position', { n: i + 1 })} · v{pin.version_no} ·{' '}
            {t(state)}
          </li>
        )
      })}
    </ol>
  )
}

// 预览随勾选变化，提交与查回属于整个资料页。列表刷新、勾选变化均不能丢失原号。
export function DisplaySession({
  csrfToken,
  rows,
  setChecked,
  children,
}: {
  csrfToken: string
  rows: Row[]
  setChecked: Dispatch<SetStateAction<string[]>>
  children: ReactNode
}) {
  const t = useTranslations('library.display')
  const search = useSearchParams()
  const [lookup, setLookup] = useState(() => libraryLocation(search)?.operation ?? null)
  const save = useSaveDisplay(csrfToken)
  const query = useDisplayReceipt(lookup)
  const receipt = lookup ? query.data : save.data
  const writing = useRef(false)
  const applied = useRef('')
  const note = useRef<HTMLDivElement>(null)
  const pending = receipt?.outcomes.includes('pending')
  const review =
    receipt?.request.targets
      .filter(
        (pin, i) =>
          ['review', 'unavailable'].includes(receipt.outcomes[i]) &&
          rows.some((row) => keyOf(row) === keyOf(pin)),
      )
      .map(keyOf) ?? []
  const blocked = save.isPending || !!pending || (!!lookup && !receipt)
  useEffect(() => {
    if (!receipt) return
    const key = receipt.operation_id + receipt.outcomes.join()
    if (key === applied.current) return
    applied.current = key
    const done = new Set(
      receipt.request.targets
        .filter((_, i) => ['changed', 'unchanged'].includes(receipt.outcomes[i]))
        .map(keyOf),
    )
    setChecked((ids) => ids.filter((id) => !done.has(id)))
    note.current?.scrollIntoView?.({ block: 'nearest' })
  }, [receipt, setChecked])
  const submit = (current: DisplayPreview | DisplayReceipt) => {
    if (writing.current) return
    const resume = 'operation_id' in current
    const operation = resume ? current.operation_id : crypto.randomUUID()
    writing.current = true
    remember('displayOperation', operation)
    setLookup(null)
    save.mutate(
      { operation, current },
      {
        onSettled: (_, err) => {
          writing.current = false
          if (!err) return
          if (
            !resume &&
            err instanceof ApiClientError &&
            [400, 401, 403, 404, 409, 422].includes(err.status)
          ) {
            remember('displayOperation', null)
            return
          }
          setLookup(operation)
        },
      },
    )
  }
  return (
    <Submit.Provider value={blocked ? null : submit}>
      <div className="space-y-5">
        <div
          ref={note}
          role="status"
          className="min-w-0 space-y-1 text-sm [overflow-wrap:anywhere]"
        >
          {save.isPending ? (
            t('saving')
          ) : receipt ? (
            <>
              <p>
                {t(receipt.request.visible ? 'added' : 'removed', {
                  app: receipt.request.app,
                  count: receipt.outcomes.filter((s) => s === 'changed').length,
                })}{' '}
                · {t('receipt', { id: receipt.operation_id })}
              </p>
              <Versions data={receipt} rows={rows} />
              {lookup && review.length > 0 && !blocked && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setChecked((ids) => [...new Set([...ids, ...review])])}
                >
                  {t('selectReview')}
                </Button>
              )}
              {pending && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={query.isFetching || query.isError}
                  onClick={() => submit(receipt)}
                >
                  {t('continue')}
                </Button>
              )}
            </>
          ) : save.isError && !lookup ? (
            <ErrorNote error={save.error} />
          ) : null}
          {lookup && (!receipt || query.isError) && (
            <>
              <p>{t('unverified', { id: lookup })}</p>
              <Button
                type="button"
                variant="outline"
                disabled={query.isFetching}
                onClick={() => void query.refetch()}
              >
                {t('check')}
              </Button>
            </>
          )}
        </div>
        {children}
      </div>
    </Submit.Provider>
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
  const preview = useDisplayPreview(csrfToken)
  const submit = useContext(Submit)
  const data = preview.data
  const count = data?.checks.filter((c) => c.state === 'change').length ?? 0
  const pending = preview.isPending || !submit
  const start = (app: DisplayRequest['app'], visible: boolean) => {
    preview.mutate({
      app,
      visible,
      targets: rows.map(({ material_id, version_no }) => ({ material_id, version_no })),
    })
  }
  const confirm = () => {
    if (!data || !count || !submit) return
    preview.reset()
    submit(data)
  }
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
              count,
            })}
          </p>
          <Versions data={data} rows={rows} />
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
            {count > 0 && (
              <Button type="button" disabled={pending} onClick={confirm}>
                {t('confirm')}
              </Button>
            )}
          </div>
        </div>
      )}
      <ErrorNote error={preview.error} />
    </div>
  )
}
