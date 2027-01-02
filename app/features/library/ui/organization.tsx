'use client'

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useFormatter, useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import type { Decision, Receipt } from '@/contracts/organization'
import { ApiClientError } from '@/lib/common/api-client'
import { organizationDecision, organizationKeys, useOrganization } from '../api/organization'
import { remember } from '../model/library'
import { Release, OrganizationIssue, type Selected } from './organization-release'
import { OrganizationResult } from './organization-result'

const Select = createContext<(() => void) | null>(null)
export function OrganizationButton() {
  const select = useContext(Select)
  const t = useTranslations('library.organization')
  return select ? (
    <Button type="button" variant="outline" onClick={select}>
      {t('open')}
    </Button>
  ) : null
}

const names = {
  manual: 'manual',
  enable: 'enable',
  disable: 'disable',
  withdraw: 'withdraw',
  edit: 'save',
  adopt: 'adopt',
  discard: 'discard',
}
type Lookup = { operation: string; expected?: Decision }
type Props = {
  csrfToken: string
  requested?: string | null
  initial: string | null
  current: Selected | null
  children?: ReactNode
}

export function OrganizationDesk({ current, csrfToken, initial, requested, children }: Props) {
  const t = useTranslations('library.organization')
  const format = useFormatter()
  const panel = useRef<HTMLElement>(null)
  const writing = useRef(false)
  const [open, show] = useState(!!initial || !!requested)
  const [sending, setSending] = useState<string | null>(null)
  const [lookup, check] = useState<Lookup | null>(initial ? { operation: initial } : null)
  const [saved, save] = useState<Receipt | null>(null)
  const [error, fail] = useState<unknown>(null)
  const [view, select] = useState<string | null | undefined>(requested ?? undefined)
  const [after, page] = useState<string | null>(null)
  const recovered = useQuery({
    queryKey: [...organizationKeys, 'receipt', lookup?.operation],
    enabled: open && !!lookup,
    queryFn: () => organizationDecision(lookup!.operation, lookup?.expected),
    retry: false,
    gcTime: 0,
    staleTime: Infinity,
  })
  const receipt = saved ?? recovered.data
  const client = useQueryClient()
  useEffect(() => {
    if (receipt || lookup) void client.invalidateQueries({ queryKey: ['object'] })
  }, [client, receipt, lookup])
  const blocked = !!sending || (!!lookup && !receipt)
  const work = view === undefined ? (receipt?.work ?? null) : view
  const history = useOrganization(open && !blocked, work, after, receipt?.operation ?? null)
  const info = history.isSuccess && !history.isFetching ? history.data : null
  const focus = () => panel.current?.scrollIntoView?.({ block: 'start' })
  function navigate(id: string | null, offset: string | null = null) {
    show(true)
    if (!blocked) {
      select(id)
      page(offset)
      fail(null)
    }
    focus()
  }
  async function decide(decision: Decision) {
    if (writing.current || blocked) return
    const operation = crypto.randomUUID()
    writing.current = true
    remember('organizationOperation', operation)
    check(null)
    save(null)
    fail(null)
    setSending(operation)
    focus()
    try {
      const result = await organizationDecision(operation, decision, csrfToken)
      save(result)
      select(undefined)
      page(null)
    } catch (e) {
      if (e instanceof ApiClientError && [400, 401, 403, 404, 409, 422].includes(e.status)) {
        remember('organizationOperation', null)
        fail(e)
        void client.invalidateQueries({ queryKey: ['object'] })
        select(work)
        void history.refetch()
      } else {
        check({ operation, expected: decision })
        select(undefined)
        page(null)
      }
    } finally {
      writing.current = false
      setSending(null)
    }
  }
  return (
    <Select.Provider value={current ? () => navigate(null) : null}>
      <section
        ref={panel}
        className="min-w-0 scroll-mt-20 space-y-3 text-sm [overflow-wrap:anywhere]"
        aria-label={t('title')}
      >
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" aria-expanded={open} onClick={() => show(!open)}>
            {t('title')}
          </Button>
          {open && !blocked && (
            <Button
              type="button"
              variant="ghost"
              disabled={history.isFetching}
              onClick={() => void history.refetch()}
            >
              {t('refresh')}
            </Button>
          )}
        </div>
        {open && (
          <div className="space-y-4 rounded-lg border p-4">
            {receipt && (
              <div role="status" className="bg-muted rounded-md p-3">
                <p>
                  {t('receipt', {
                    action: t(names[receipt.action]),
                    date: format.dateTime(new Date(receipt.at), {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    }),
                  })}
                </p>
                <p className="text-xs">{t('operation', { id: receipt.operation })}</p>
              </div>
            )}
            {!!error && <OrganizationIssue error={error} />}
            {blocked ? (
              <div role="status">
                <p>{t('operation', { id: sending ?? lookup!.operation })}</p>
                {recovered.isError && !recovered.isFetching ? (
                  <>
                    <p>{t('unknown')}</p>
                    <Button type="button" onClick={() => void recovered.refetch()}>
                      {t('lookup')}
                    </Button>
                  </>
                ) : (
                  <p>{t('pending')}</p>
                )}
              </div>
            ) : (
              <>
                {work && (
                  <Button type="button" variant="outline" onClick={() => navigate(null)}>
                    {t('back')}
                  </Button>
                )}
                {history.isFetching ? (
                  <p role="status">{t('pending')}</p>
                ) : (
                  history.isError && <p role="alert">{t('refreshFailed')}</p>
                )}
                {info && (
                  <>
                    {!work && (
                      <>
                        <p>{t('explain')}</p>
                        <Release
                          key={[
                            current?.material,
                            current?.original,
                            current?.version,
                            info.revision,
                          ].join('/')}
                          current={current}
                          csrfToken={csrfToken}
                          revision={info.revision}
                          automatic={info.automatic}
                          decide={decide}
                        />
                        <h3 className="font-semibold">{t('history')}</h3>
                        {!info.orders.length && <p>{t('empty')}</p>}
                      </>
                    )}
                    {info.orders.map((job) => (
                      <OrganizationResult
                        csrfToken={csrfToken}
                        key={job.id}
                        job={job}
                        decide={decide}
                        open={work ? undefined : (id) => navigate(id)}
                      />
                    ))}
                    {after && (
                      <Button type="button" variant="ghost" onClick={() => navigate(null)}>
                        {t('latest')}
                      </Button>
                    )}
                    {info.more && (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => navigate(null, info.orders.at(-1)!.id)}
                      >
                        {t('more')}
                      </Button>
                    )}
                  </>
                )}
              </>
            )}
          </div>
        )}
      </section>
      {children}
    </Select.Provider>
  )
}
