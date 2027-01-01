'use client'

import { useTranslations } from 'next-intl'
import { useState, useRef, useEffect } from 'react'
import {
  availableKind,
  authorizationKinds,
  authorizationStates,
  type PlatformPreview,
} from '@/contracts/library'
import { ApiClientError } from '@/lib/common/api-client'
import { useSearchParams } from 'next/navigation'
import { DecisionPreview, DecisionReceipt } from './platform-decision'

import { Button } from '@/components/ui/button'
import { Link } from '@/i18n/navigation'

import { useAuthorizations, usePlatformDecisions } from '../api/library'
import { AuthorizationList } from './authorization-list'
import { paths } from '../model/library'
import { ErrorNote } from './error-note'
import { SharePanel } from './sharing'
import { ReadReceipts } from './read-receipts'

export function ConsentsPanel({ csrfToken }: { csrfToken: string }): React.JSX.Element {
  const search = useSearchParams()
  const t = useTranslations('library.authorizations')
  const pinned = new URLSearchParams()
  for (const k of ['material_id', 'version_no']) {
    if (search.has(k)) pinned.set(k, search.get(k) ?? '')
  }
  const view = search.has('withdrawal') ? 'issued' : (search.get('view') ?? 'issued')
  const nav = ['issued', 'received', 'reads']
  const id = search.get('material_id')
  const version = search.get('version_no')
  const all = useTranslations('library.reads')('allVersions')
  const href = (tab: string) => {
    const target = new URLSearchParams(pinned)
    if (tab === 'reads' && id && !version) target.set('version_no', 'all')
    if (tab !== 'reads' && version === 'all') target.delete('version_no')
    target.set('view', tab)
    return paths.consents + '?' + target
  }
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
  const keys = ['authorization_id', 'kind', 'days', 'state', 'search']
  const invalid =
    !nav.includes(view) ||
    ['material_id', 'version_no', 'view', 'withdrawal', 'shareOperation', ...keys].some(
      (k) => search.getAll(k).length > 1,
    ) ||
    (view === 'reads' && keys.some((k) => search.has(k))) ||
    ['material_id', 'authorization_id', 'withdrawal', 'shareOperation'].some(
      (k) => search.has(k) && !uuid.test(search.get(k) ?? ''),
    ) ||
    (search.has('withdrawal') && search.has('view') && search.get('view') !== 'issued') ||
    (search.has('kind') &&
      !authorizationKinds.some(
        (k) => availableKind(k, view === 'received') && k === search.get('kind'),
      )) ||
    (search.has('shareOperation') &&
      (search.has('withdrawal') ||
        view === 'reads' ||
        (search.has('kind') && search.get('kind') !== 'sharing'))) ||
    (search.has('withdrawal') && search.get('kind') === 'sharing') ||
    (search.has('state') && !authorizationStates.some((s) => s === search.get('state'))) ||
    (search.has('days') && !['7', '30', '90'].includes(search.get('days') ?? '')) ||
    (search.get('search')?.length ?? 0) > 200 ||
    (view === 'reads' && id && !version) ||
    (version !== null &&
      (!id || (!(view === 'reads' && version === 'all') && !/^[1-9][0-9]{0,8}$/.test(version))))
  if (invalid)
    return (
      <p role="alert">
        {t('invalid')}{' '}
        <Link className="underline" href={paths.consents}>
          {t('reset')}
        </Link>
      </p>
    )
  const initial = new URLSearchParams(pinned)
  initial.set('view', view)
  for (const key of keys) {
    if (search.has(key)) initial.set(key, search.get(key) ?? '')
  }
  return (
    <div className="space-y-4 [overflow-wrap:anywhere]">
      <nav aria-label={t('views')} className="flex flex-wrap gap-2 border-b">
        {nav.map((k) => (
          <Link
            key={k}
            href={href(k)}
            aria-current={k === view ? 'page' : undefined}
            className={
              'inline-flex min-h-11 items-center border-b-2 px-2 text-sm ' +
              (k === view
                ? 'border-primary font-medium'
                : 'text-muted-foreground border-transparent')
            }
          >
            {t(k)}
            {k === 'reads' && id && (!version || version === 'all') ? ' · ' + all : ''}
          </Link>
        ))}
      </nav>
      {(id || initial.has('authorization_id')) && (
        <p className="text-sm">
          {t('limited')} {initial.get('authorization_id')} {id}{' '}
          {version === 'all' ? ' · ' + all : version ? ' v' + version : null}{' '}
          <Link className="underline" href={paths.consents + '?view=' + view}>
            {t('clear')}
          </Link>
        </p>
      )}
      {(search.has('shareOperation') || search.get('kind') === 'sharing') && (
        <SharePanel
          key={'share:' + initial.toString()}
          csrfToken={csrfToken}
          operation={search.get('shareOperation')}
          authorization={search.get('authorization_id')}
          material={id}
          version={version ? Number(version) : null}
          received={view === 'received'}
        />
      )}
      {view === 'reads' ? (
        <ReadReceipts
          key={pinned.toString()}
          owner={false}
          id={id ?? undefined}
          version={version ?? undefined}
          expanded
        />
      ) : (
        <Register key={initial.toString()} csrfToken={csrfToken} initial={initial} />
      )}
    </div>
  )
}

function Register({ csrfToken, initial }: { csrfToken: string; initial: URLSearchParams }) {
  const t = useTranslations('library.consents')
  const [filters, change] = useState(initial)
  const received = filters.get('view') === 'received'
  const consents = useAuthorizations(filters.toString())
  const [selected, select] = useState<string>()
  const { pending, preview, withdraw, lookup } = usePlatformDecisions(csrfToken, !received)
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
  // A temporary lookup failure keeps the last confirmed receipt. An access
  // denial invalidates the whole view, including pages and decisions in memory.
  if (
    [consents, pending, preview, withdraw, lookup].some(
      ({ error }) => error instanceof ApiClientError && [401, 403, 404].includes(error.status),
    )
  )
    return (
      <div className="space-y-2">
        <p role="alert">{t('denied')}</p>
        <Button type="button" onClick={() => window.location.reload()}>
          {t('checkScope')}
        </Button>
        {unverified && (
          <a className="block underline" href={paths.consents}>
            {t('backToList')}
          </a>
        )}
      </div>
    )
  const nameOf = (id: string | null) =>
    consents.data?.pages.flatMap((page) => page.items).find((r) => r.material_id === id)?.name ??
    id ??
    '—'
  return (
    <div className="space-y-3">
      {!received && (
        <>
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
          <ErrorNote error={preview.error ?? (!unverified ? withdraw.error : null)} />
        </>
      )}
      <AuthorizationList
        received={received}
        filters={filters}
        change={(params) => {
          preview.reset()
          select(undefined)
          change(params)
        }}
        result={consents}
        renderProcess={(c, key) => (
          <>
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
                select(key)
                preview.mutate(c)
              }}
            >
              {t('preview')}
            </Button>
            {selected === key &&
              preview.data &&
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
          </>
        )}
      />
    </div>
  )
}
