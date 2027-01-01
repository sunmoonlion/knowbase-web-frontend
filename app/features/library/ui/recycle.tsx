'use client'

import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import { useFormatter, useTranslations } from 'next-intl'
import { createContext, useContext, useRef, useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { z } from 'zod'
import type { BinItem, Decision, Detail, Preview, Receipt } from '@/contracts/recycle'
import { ApiClientError } from '@/lib/common/api-client'
import { Link } from '@/i18n/navigation'
import { binPage, decide, denial, removalQuery, snapshot } from '../api/recycle'
import { keys } from '../api/library'
import { formatBytes, remember } from '../model/library'

const Session = createContext<{
  locked: boolean
  send: (decisions: Decision[], done?: (material: string) => void) => Promise<void>
} | null>(null)

export function RecycleSession({
  csrfToken,
  initial,
  children,
}: {
  csrfToken: string
  initial?: string | null
  children: ReactNode
}) {
  const t = useTranslations('library.recycle')
  const client = useQueryClient()
  const [open, show] = useState(!!initial)
  const [pending, track] = useState(initial)
  const [active, select] = useState<string>()
  const [receipt, save] = useState<Receipt>()
  const [notice, setNotice] = useState<'rejected' | 'denied'>()
  const [busy, setBusy] = useState(false)
  const sending = useRef(false)
  const panel = useRef<HTMLElement>(null)
  function locate(operation: string | null) {
    remember('recycleOperation', operation)
    track(operation)
  }
  async function send(decisions: Decision[], done?: (material: string) => void) {
    if (sending.current || (decisions.length ? pending : !pending)) return
    sending.current = true
    setBusy(true)
    setNotice(undefined)
    show(true)
    try {
      for (const decision of decisions.length ? decisions : [undefined]) {
        const operation = decision ? crypto.randomUUID() : pending!
        if (decision) locate(operation)
        save(undefined)
        select(undefined)
        try {
          const result = await decide(csrfToken, operation, decision)
          locate(null)
          save(result)
          select(result.record)
          if (decision?.action === 'remove') done?.(decision.view.material)
        } catch (error) {
          if (!decision && denial(error)) {
            setNotice('denied')
          } else if (
            decision &&
            error instanceof ApiClientError &&
            [400, 401, 403, 404, 409, 422].includes(error.status)
          ) {
            setNotice('rejected')
            locate(null)
          }
          break
        }
      }
    } finally {
      sending.current = false
      setBusy(false)
      void client.invalidateQueries({ queryKey: keys.all })
      void client.invalidateQueries({ queryKey: ['recycle'] })
      panel.current?.focus()
    }
  }
  return (
    <Session.Provider value={{ locked: busy || !!pending, send }}>
      <section
        ref={panel}
        tabIndex={-1}
        aria-label={t('title')}
        className="min-w-0 space-y-2 text-sm wrap-anywhere"
      >
        <Button type="button" variant="outline" aria-expanded={open} onClick={() => show(!open)}>
          {t('title')}
        </Button>
        {busy && <p role="status">{t('checking')}</p>}
        {!busy && pending && (
          <div role="status" className="space-y-1">
            <p>{t('uncertain', { operation: pending })}</p>
            <Button type="button" onClick={() => void send([])}>
              {t('recall')}
            </Button>
          </div>
        )}
        {notice && <p role="alert">{t(notice)}</p>}
        {open && <Bin csrfToken={csrfToken} active={active} select={select} receipt={receipt} />}
      </section>
      {children}
    </Session.Provider>
  )
}

function Versions({ versions }: { versions: Preview['versions'] }) {
  const t = useTranslations('library.recycle')
  return (
    <ul className="space-y-1">
      {versions.map((v) => (
        <li key={v.version}>
          {t('version', { version: v.version })} · {formatBytes(v.size)} ·{' '}
          {v.effects.map((key) => t('effect.' + key)).join(' / ') || t('none')}
        </li>
      ))}
    </ul>
  )
}

export function Removal({
  ids,
  bulk,
  done,
}: {
  ids: string[]
  bulk?: boolean
  done: (material: string) => void
}) {
  const session = useContext(Session)!
  const t = useTranslations('library.recycle')
  const [asking, review] = useState(false)
  const previews = useQueries({ queries: asking ? ids.map(removalQuery) : [] })
  const decisions = previews.flatMap((q) =>
    q.isSuccess && !q.isFetching ? [{ action: 'remove' as const, view: q.data }] : [],
  )
  if (!asking)
    return (
      <Button
        type="button"
        variant="destructive"
        size="xs"
        disabled={session.locked}
        onClick={() => review(true)}
      >
        {t(bulk ? 'bulk' : 'start')}
      </Button>
    )
  return (
    <div className="w-full space-y-2 text-sm wrap-anywhere">
      <p>{t('explain', { count: ids.length })}</p>
      {previews.map((q, i) => (
        <div className="rounded-md border p-2" key={ids[i]}>
          {q.isSuccess ? (
            <>
              <strong>{q.data.name}</strong>
              <Versions versions={q.data.versions} />
              <p>{q.data.policy_days ? t('days', { days: q.data.policy_days }) : t('undated')}</p>
            </>
          ) : q.isError ? (
            <>
              <p role="alert">{t(denial(q.error) ? 'denied' : 'incomplete')}</p>
              <Button type="button" variant="outline" onClick={() => void q.refetch()}>
                {t('refresh')}
              </Button>
            </>
          ) : (
            t('checking')
          )}
        </div>
      ))}
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="destructive"
          disabled={session.locked || decisions.length !== ids.length}
          onClick={() => {
            review(false)
            void session.send(decisions, done)
          }}
        >
          {t('confirm')}
        </Button>
        <Button type="button" variant="ghost" onClick={() => review(false)}>
          {t('cancel')}
        </Button>
      </div>
    </div>
  )
}

function Moment({ value }: { value: string }) {
  const format = useFormatter()
  return (
    <time dateTime={value}>
      {format.dateTime(new Date(value), {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: 'Asia/Shanghai',
      })}
    </time>
  )
}

function Row({ item }: { item: BinItem }) {
  const t = useTranslations('library.recycle')
  return (
    <>
      <strong>{item.name || t('hidden')}</strong> · {t('state.' + item.state)}
      <p>
        {t('folders')} {item.folders.join(' / ') || t('unfiled')}
      </p>
      <p>
        {t('removed')} <Moment value={item.started} />
      </p>
      {item.due ? (
        <p>
          {t('due')} <Moment value={item.due} />
        </p>
      ) : (
        <p>{t('undated')}</p>
      )}
    </>
  )
}

function Proof({ receipt }: { receipt: Receipt }) {
  const t = useTranslations('library.recycle')
  return (
    <p>
      {t('state.' + receipt.state)} · <Moment value={receipt.at} /> ·{' '}
      <Link className="underline" href={'/library?recycleOperation=' + receipt.operation}>
        {t('operation', { operation: receipt.operation })}
      </Link>
    </p>
  )
}

function Clearance({ view, waiting }: { view: Detail; waiting: boolean }) {
  const t = useTranslations('library.recycle')
  const [confirm, ask] = useState(false)
  const session = useContext(Session)!
  const disabled = waiting || session.locked
  const plan = view.clearance
  return (
    <>
      {view.steps.length > 0 && (
        <section className="space-y-2" aria-label={t('progress')}>
          <h3 className="font-semibold">{t('progress')}</h3>
          <ol className="divide-y">
            {view.steps.map((step) => (
              <li key={step.operation} className="py-1">
                {t('version', { version: step.version })} · {t('part.' + step.part)} ·{' '}
                {t('status.' + step.state)}
                {step.part === 'supply' && step.state === 'waiting' && <p>{t('copyPending')}</p>}
                {step.keep_until && (
                  <p>
                    {t('sourceTerm')} <Moment value={step.keep_until} />
                  </p>
                )}
                {step.reasons.length > 0 && (
                  <p>{step.reasons.map((r) => t('effect.' + r)).join(' / ')}</p>
                )}
                <p className="text-muted-foreground text-xs">
                  <Moment value={step.updated} />
                </p>
              </li>
            ))}
          </ol>
        </section>
      )}
      {view.review_at && (
        <p>
          {t('nextReview')} <Moment value={view.review_at} />
        </p>
      )}
      {view.stoppable && (
        <Button
          type="button"
          variant="outline"
          disabled={disabled}
          onClick={() => void session.send([{ action: 'stop', view }])}
        >
          {t('withdraw')}
        </Button>
      )}
      {plan &&
        (!confirm ? (
          <Button
            type="button"
            variant="outline"
            className="text-destructive"
            disabled={disabled}
            onClick={() => ask(true)}
          >
            {t('impact')}
          </Button>
        ) : (
          <section className="bg-background space-y-2 rounded-lg border p-3">
            <h3 className="font-semibold">{t('prompt')}</h3>
            <ul className="space-y-1">
              {plan.versions.map((v) => (
                <li key={v.version}>
                  {t('version', { version: v.version })} · {t('scope.' + v.effect)}
                  {v.reasons.length > 0 && (
                    <p>{v.reasons.map((r) => t('effect.' + r)).join(' / ')}</p>
                  )}
                </li>
              ))}
            </ul>
            <p>{t('warning')}</p>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" onClick={() => ask(false)}>
                {t('cancel')}
              </Button>
              <Button
                type="button"
                variant="destructive"
                disabled={disabled}
                onClick={() => void session.send([{ action: 'clear', view }])}
              >
                {t('confirmClear')}
              </Button>
            </div>
          </section>
        ))}
    </>
  )
}

function Progress({ id, receipt }: { id: string; receipt?: Receipt }) {
  const t = useTranslations('library.recycle')
  const session = useContext(Session)!
  const detail = useQuery({
    queryKey: ['recycle', 'record', id, receipt?.operation],
    queryFn: () => snapshot(id),
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: 'always',
  })
  const visible = detail.isSuccess ? detail.data : undefined
  if (denial(detail.error)) return <p role="alert">{t('denied')}</p>
  return (
    <article className="bg-muted space-y-2 rounded-md p-3">
      <p>{t('record', { record: id })}</p>
      {visible && (
        <>
          <Row item={visible} />
          <Versions versions={visible.versions} />
          <Clearance
            view={visible}
            waiting={detail.isFetching}
            key={visible.clearance?.preview ?? visible.revision}
          />
          {visible.recoverable && (
            <>
              <p>{t('terms')}</p>
              <Button
                type="button"
                disabled={detail.isFetching || session.locked}
                onClick={() => void session.send([{ action: 'restore', view: visible }])}
              >
                {t('restore')}
              </Button>
            </>
          )}
        </>
      )}
      {receipt && (
        <div role="status">
          <Proof receipt={receipt} />
        </div>
      )}
      {visible?.history
        .filter((event) => event.operation !== receipt?.operation)
        .map((event) => (
          <Proof key={event.operation} receipt={event} />
        ))}
      {detail.isError && <p role="alert">{t('latest')}</p>}
      <Button
        type="button"
        variant="outline"
        disabled={detail.isFetching}
        onClick={() => void detail.refetch()}
      >
        {t('refresh')}
      </Button>
    </article>
  )
}

function Bin({
  csrfToken,
  active,
  select,
  receipt,
}: {
  csrfToken: string
  active?: string
  select: (id: string) => void
  receipt?: Receipt
}) {
  const t = useTranslations('library.recycle')
  const [filter, apply] = useState<Record<string, string>>({})
  const [after, move] = useState<string>()
  const [invalid, bad] = useState(false)
  const list = useQuery({
    queryKey: ['recycle', 'records', filter, after],
    queryFn: () => binPage(csrfToken, filter, after),
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: 'always',
  })
  return (
    <div className="space-y-2 rounded-lg border p-3">
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault()
          const id = z
            .uuid()
            .safeParse(String(new FormData(event.currentTarget).get('record')).trim())
          bad(!id.success)
          if (id.success) select(id.data)
        }}
      >
        <label className="min-w-0 flex-1">
          {t('byId')}
          <Input name="record" required autoComplete="off" />
        </label>
        <Button type="submit" variant="outline">
          {t('trace')}
        </Button>
      </form>
      {invalid && <p role="alert">{t('invalid')}</p>}
      {active && (
        <Progress
          key={active}
          id={active}
          receipt={receipt?.record === active ? receipt : undefined}
        />
      )}
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          const fields = new FormData(e.currentTarget)
          const values: Record<string, string> = {}
          for (const [key, value] of fields)
            if (String(value).trim()) values[key] = String(value).trim()
          move(undefined)
          apply(values)
          if (!after && JSON.stringify(values) === JSON.stringify(filter)) void list.refetch()
        }}
      >
        <label>
          {t('name')}
          <Input type="search" name="name" maxLength={200} />
        </label>
        {(['startDate', 'endDate'] as const).map((field, i) => (
          <label key={field}>
            {t(field)}
            <Input type="date" name={i ? 'end' : 'start'} />
          </label>
        ))}
        <label>
          {t('filter')}
          <select className="block h-9 rounded-md border px-2" name="state">
            <option value="">{t('all')}</option>
            {['recycled', 'restored', 'held', 'clearing', 'retained', 'cleared', 'stopped'].map(
              (value) => (
                <option key={value} value={value}>
                  {t('state.' + value)}
                </option>
              ),
            )}
          </select>
        </label>
        <Button type="submit">{t('find')}</Button>
      </form>
      {list.isError ? (
        <>
          <p role="alert">{t(denial(list.error) ? 'denied' : 'listError')}</p>
          <Button type="button" variant="outline" onClick={() => void list.refetch()}>
            {t('refresh')}
          </Button>
        </>
      ) : list.isSuccess ? (
        <ul className="divide-y">
          {list.data.records.length ? (
            list.data.records.map((item) => (
              <li
                key={item.record}
                className="flex flex-wrap items-center justify-between gap-2 py-2"
              >
                <div>
                  <Row item={item} />
                </div>
                <Button
                  type="button"
                  variant="outline"
                  disabled={active === item.record}
                  onClick={() => select(item.record)}
                >
                  {t('details')}
                </Button>
              </li>
            ))
          ) : (
            <li>{t('empty')}</li>
          )}
        </ul>
      ) : (
        <p>{t('checking')}</p>
      )}
      {after && (
        <Button type="button" variant="outline" onClick={() => move(undefined)}>
          {t('first')}
        </Button>
      )}
      {list.isSuccess && list.data.after && (
        <Button type="button" variant="outline" onClick={() => move(list.data.after!)}>
          {t('next')}
        </Button>
      )}
    </div>
  )
}
