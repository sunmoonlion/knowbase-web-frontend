'use client'

import { useFormatter, useTranslations } from 'next-intl'
import type { ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { MaterialUseLink } from './material-use-link'
import { Link } from '@/i18n/navigation'
import { methodLink } from '@/lib/library-location'
import {
  authorizationKinds,
  availableKind,
  authorizationStates,
  type AuthorizationRow,
  type PlatformConsent,
} from '@/contracts/library'
import { useShareExpiry } from './share-expiry'
import { paths } from '../model/library'
import type { useAuthorizations } from '../api/library'

export function AuthorizationList({
  received,
  filters,
  change,
  result,
  renderProcess,
}: {
  received: boolean
  filters: URLSearchParams
  change: (value: URLSearchParams) => void
  result: ReturnType<typeof useAuthorizations>
  renderProcess: (process: PlatformConsent, key: string) => ReactNode
}): React.JSX.Element {
  const t = useTranslations('library.authorizations')
  const tm = useTranslations('library.methods')
  const tc = useTranslations('library.consents')
  const format = useFormatter()
  const when = (iso: string): string =>
    format.dateTime(new Date(iso), { dateStyle: 'medium', timeStyle: 'short' })
  const rows = result.data?.pages
    .flatMap((p) => p.items)
    .filter((r) => !result.isError || (r.kind !== 'sharing' && !r.held))
  const checked = result.data?.pages[0]?.checked_at
  const filter = (name: string, choices: readonly string[], group: string): React.JSX.Element => (
    <label className="grid gap-1 text-sm">
      {t(name)}
      <select
        name={name}
        className="bg-background h-10 rounded-md border px-2"
        defaultValue={filters.get(name) ?? ''}
      >
        <option value="">{t('all')}</option>
        {choices.map((choice) => (
          <option key={choice} value={choice}>
            {t(group + '.' + choice)}
          </option>
        ))}
      </select>
    </label>
  )
  return (
    <section className="min-w-0 space-y-4">
      <form
        key={filters.toString()}
        className="space-y-3 rounded-lg border p-3"
        onSubmit={(e) => {
          e.preventDefault()
          const next = new URLSearchParams(filters)
          for (const [key, value] of new FormData(e.currentTarget)) {
            const text = String(value).trim()
            if (text) next.set(key, text)
            else next.delete(key)
          }
          change(next)
        }}
      >
        <label className="grid gap-1 text-sm">
          {t('search')}
          <Input
            name="search"
            type="search"
            maxLength={200}
            defaultValue={filters.get('search') ?? ''}
          />
        </label>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {filter(
            'kind',
            authorizationKinds.filter((k) => availableKind(k, received)),
            'kinds',
          )}
          {filter('state', authorizationStates, 'states')}
          {filter('days', ['7', '30', '90'], 'windows')}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit">{t('apply')}</Button>
          <Button
            type="reset"
            variant="outline"
            onClick={() => {
              const next = new URLSearchParams(filters)
              for (const key of ['search', 'state', 'kind', 'days']) next.delete(key)
              change(next)
            }}
          >
            {t('reset')}
          </Button>
          <Button
            type="button"
            variant="ghost"
            disabled={result.isFetching}
            onClick={() => void result.refetch()}
          >
            {t('refresh')}
          </Button>
        </div>
      </form>
      {checked && (
        <p className="text-muted-foreground text-xs">{t('checked', { date: when(checked) })}</p>
      )}
      {result.isPending && <p role="status">{t('loading')}</p>}
      {result.isError && <p role="alert">{t('offline')}</p>}
      {result.isSuccess && rows?.length === 0 && (
        <p role="status">
          {t(filters.size > 1 ? 'noMatch' : received ? 'noReceived' : 'noIssued')}
        </p>
      )}
      <ul className="divide-y border-y">
        {rows?.map((row) => (
          <Entry
            key={row.key}
            until={row.kind === 'sharing' && row.state === 'active' ? row.expires_at : null}
          >
            <header className="flex flex-wrap items-center justify-between gap-2">
              <strong className="min-w-0">
                {row.name ??
                  row.material_id ??
                  (row.kind === 'subscription' && row.purpose
                    ? row.purpose
                    : t('kinds.' + row.kind))}
                {row.version_no ? ' · v' + row.version_no : null}
              </strong>
              <span className="rounded border px-2 py-1 text-xs">
                {t('states.' + (result.isError ? 'unverified' : row.state))}
              </span>
            </header>
            <p>
              {t('kinds.' + row.kind)}
              {row.app ? ' · ' + row.app : null}
              {row.purpose && row.kind !== 'subscription'
                ? ' · ' +
                  (row.kind === 'platform' && tc.has('kind.' + row.purpose)
                    ? tc('kind.' + row.purpose)
                    : t.has('terms.' + row.purpose)
                      ? t('terms.' + row.purpose)
                      : row.purpose)
                : null}
            </p>
            {row.method && <p>{row.method.purpose}</p>}
            <p className="text-muted-foreground text-xs">
              {tc('since', { date: when(row.created_at) })} ·{' '}
              {row.held && row.basis
                ? tm(row.basis)
                : row.ended_at
                  ? t('endedAt', { date: when(row.ended_at) })
                  : row.expires_at
                    ? tc('until', { date: when(row.expires_at) })
                    : row.kind === 'platform'
                      ? tc('untilProcess')
                      : t('noDeadline')}
            </p>
            {row.starts_at && <p>{t('starts', { date: when(row.starts_at) })}</p>}
            {row.operator_reads !== null && (
              <p>{tc('operatorReads', { count: row.operator_reads })}</p>
            )}
            <Scope row={row} />
            {!result.isError && (
              <div className="space-y-2">
                {row.held &&
                  (row.name ? (
                    <Link
                      className="inline-flex min-h-11 items-center underline"
                      href={methodLink(row.held, row.authorization_id)}
                    >
                      {t('methodDetail')}
                    </Link>
                  ) : (
                    <p>{tm('conflict')}</p>
                  ))}
                {row.state !== 'unverified' &&
                  (row.kind === 'run' ||
                    (row.kind === 'method' &&
                      row.method &&
                      row.method.material_id === row.material_id &&
                      row.method.version_no === row.version_no)) && (
                    <MaterialUseLink
                      app={row.app}
                      process={row.purpose}
                      grant={row.authorization_id}
                      material={row.material_id}
                      version={row.version_no}
                      call={row.method?.path.at(-1)?.call_id ?? null}
                    />
                  )}
                {row.kind === 'platform' &&
                  row.state === 'active' &&
                  row.app &&
                  row.purpose &&
                  row.reference &&
                  renderProcess({ app: row.app, kind: row.purpose, ref: row.reference }, row.key)}
                {row.kind === 'subscription' && row.reference && row.revision && (
                  <Link
                    href={
                      '/subscriptions?' +
                      new URLSearchParams({
                        subscription: row.reference,
                        revision: String(row.revision),
                      })
                    }
                    className="inline-flex min-h-10 items-center underline"
                  >
                    {t('subscription')}
                  </Link>
                )}
                {row.kind === 'sharing' && (
                  <Link
                    className="inline-flex min-h-11 items-center underline"
                    href={
                      paths.consents +
                      '?view=' +
                      (received ? 'received' : 'issued') +
                      '&kind=sharing&authorization_id=' +
                      row.authorization_id
                    }
                  >
                    {t(received && row.state === 'active' ? 'openShare' : 'reviewShare')}
                  </Link>
                )}
                {row.kind !== 'sharing' && row.material_id && row.name && (
                  <Link
                    className="inline-flex min-h-10 items-center underline"
                    href={paths.library(null, row.material_id, row.version_no)}
                  >
                    {t('material')}
                  </Link>
                )}
              </div>
            )}
          </Entry>
        ))}
      </ul>
      {result.hasNextPage && (
        <Button
          type="button"
          variant="outline"
          disabled={result.isFetching}
          onClick={() => void result.fetchNextPage()}
        >
          {t('more')}
        </Button>
      )}
    </section>
  )
}

function Entry({
  until,
  children,
}: {
  until: string | null
  children: ReactNode
}): React.JSX.Element {
  const expired = useShareExpiry(until)
  const t = useTranslations('library.authorizations')
  return (
    <li className="space-y-2 py-4 text-sm [overflow-wrap:anywhere]">
      {expired ? t('states.expired') : children}
    </li>
  )
}

function Scope({ row: r }: { row: AuthorizationRow }): React.JSX.Element {
  const tm = useTranslations('library.methods')
  const t = useTranslations('library.authorizations')
  const term = (v: string): string => (t.has('terms.' + v) ? t('terms.' + v) : v)
  return (
    <details>
      <summary className="w-fit cursor-pointer py-2 font-medium">{t('details')}</summary>
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-xs">
        <dt>{t(r.held ? 'holdingNumber' : 'number')}</dt>
        <dd>{r.authorization_id}</dd>
        {r.revision !== null && (
          <>
            <dt>{t('revision')}</dt>
            <dd>{r.revision}</dd>
          </>
        )}
        {r.reference && (
          <>
            <dt>{t('reference')}</dt>
            <dd>{r.reference}</dd>
          </>
        )}
        {r.basis && !r.held && (
          <>
            <dt>{t('basis')}</dt>
            <dd>{term(r.basis)}</dd>
          </>
        )}
        {r.scope && (
          <>
            <dt>{t('scope')}</dt>
            <dd>{term(r.scope)}</dd>
          </>
        )}
        {r.renditions.length > 0 && (
          <>
            <dt>{t('renditions')}</dt>
            <dd>{r.renditions.map((v) => term(v.kind) + ' v' + v.revision).join(' · ')}</dd>
          </>
        )}
        {r.reader_role && (
          <>
            <dt>{t('role')}</dt>
            <dd>{term(r.reader_role)}</dd>
          </>
        )}
        {r.method && (
          <>
            <dt>{t('task')}</dt>
            <dd>{r.method.task_id}</dd>
            <dt>{t('path')}</dt>
            <dd>
              <ol>
                {r.method.path.map((node, i) => (
                  <li key={node.call_id} className="mb-1">
                    {i + 1}. {node.method_id} {node.version ? 'v' + node.version : null}
                    <br />
                    {t('call')} {node.call_id}
                  </li>
                ))}
              </ol>
            </dd>
          </>
        )}
      </dl>
      <p className="text-muted-foreground mt-2 text-xs">
        {r.held
          ? tm('rights')
          : t(
              r.kind === 'run' || r.kind === 'method'
                ? 'original'
                : r.kind === 'display'
                  ? 'displayHint'
                  : r.kind === 'holding'
                    ? 'holdingHint'
                    : 'scopeHint',
            )}
      </p>
    </details>
  )
}
