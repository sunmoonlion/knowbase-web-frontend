'use client'

import { useQuery } from '@tanstack/react-query'
import { useTranslations } from 'next-intl'
import { useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { type Favorite, type FavoriteRemoval } from '@/contracts/library'
import { Link } from '@/i18n/navigation'
import { ApiClientError } from '@/lib/common/api-client'
import { favorites, removal, downloadOriginal } from '../api/favorites'
import { paths, remember } from '../model/library'

export function FavoritePanel({
  csrfToken,
  initial,
}: {
  csrfToken: string
  initial: string | null
}) {
  const t = useTranslations('library.favorites')
  const source = useTranslations('library.authorizations.terms')
  const [open, setOpen] = useState(!!initial)
  const [pending, setPending] = useState(initial)
  const [page, setPage] = useState(1)
  const [receipt, setReceipt] = useState<FavoriteRemoval | null>(null)
  const [problem, setProblem] = useState<'unavailable' | 'rejected' | null>(null)
  const [busy, setBusy] = useState(false)
  const inFlight = useRef(false)
  const list = useQuery({
    queryKey: ['library', 'favorites', page],
    queryFn: () => favorites(page),
    enabled: open,
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: 'always',
  })
  function track(id: string | null) {
    remember('favoriteOperation', id)
    setPending(id)
  }
  async function cancel(item?: Favorite) {
    if (inFlight.current || (item && pending)) return
    const operation = item ? crypto.randomUUID() : pending
    if (!operation) return
    inFlight.current = true
    setBusy(true)
    setProblem(null)
    try {
      if (item) {
        setReceipt(null)
        track(operation)
      }
      const result = await removal(csrfToken, operation, item)
      setReceipt(result)
      track(null)
      void list.refetch()
    } catch (error) {
      if (
        item &&
        error instanceof ApiClientError &&
        [400, 401, 403, 404, 409, 422].includes(error.status)
      ) {
        setProblem('rejected')
        track(null)
        void list.refetch()
      }
    } finally {
      inFlight.current = false
      setBusy(false)
    }
  }
  async function read(item: Favorite) {
    setProblem(null)
    if (!(await downloadOriginal(item).catch(() => false))) {
      setProblem('unavailable')
      void list.refetch()
    }
  }
  return (
    <section className="space-y-3 text-sm" aria-label={t('title')}>
      <Button variant="outline" aria-expanded={open} onClick={() => setOpen(!open)}>
        {t('title')}
      </Button>
      {open && (
        <>
          <p className="text-muted-foreground">{t('lead')}</p>
          {receipt && (
            <p role="status" className="break-all">
              {t('success', { id: receipt.operation, version: receipt.version_no })}
            </p>
          )}
          {pending && !busy && (
            <div role="alert" className="space-y-2 break-all">
              <p>{t('unknown', { id: pending })}</p>
              <Button onClick={() => void cancel()}>{t('check')}</Button>
            </div>
          )}
          {problem && <p role="alert">{t(problem)}</p>}
          {list.isFetching ? (
            <p>{t('loading')}</p>
          ) : list.isError ? (
            <p role="alert">{t('failed')}</p>
          ) : (
            <>
              <ul className="divide-y">
                {list.data?.items.map((item) => (
                  <li key={item.material_id} className="flex flex-wrap items-center gap-2 py-3">
                    <div className="mr-auto min-w-0 break-all">
                      <p className="font-medium">{item.name}</p>
                      <p>{t('version', { version: item.version_no })}</p>
                    </div>
                    {item.public ? (
                      <Button variant="outline" onClick={() => void read(item)}>
                        {t('download')}
                      </Button>
                    ) : (
                      <span>{t('closed')}</span>
                    )}
                    {item.sources.map((pin) => (
                      <Link
                        key={pin.holding_id}
                        className="underline"
                        href={
                          paths.library(null, item.material_id, pin.version_no) +
                          '&holding_id=' +
                          pin.holding_id
                        }
                      >
                        {source(pin.basis)} · {t('other', { version: pin.version_no })}
                      </Link>
                    ))}
                    <Button
                      variant="outline"
                      disabled={busy || !!pending}
                      onClick={() => void cancel(item)}
                    >
                      {t('remove')}
                    </Button>
                  </li>
                ))}
              </ul>
              {!list.data?.items.length && <p>{t('empty')}</p>}
            </>
          )}
          <div className="flex flex-wrap gap-2">
            {page > 1 && (
              <Button variant="outline" onClick={() => setPage(page - 1)}>
                {t('prev')}
              </Button>
            )}
            {!list.isError && list.data?.more && (
              <Button variant="outline" onClick={() => setPage(page + 1)}>
                {t('next')}
              </Button>
            )}
            <Button variant="ghost" onClick={() => void list.refetch()}>
              {t('refresh')}
            </Button>
          </div>
        </>
      )}
    </section>
  )
}
