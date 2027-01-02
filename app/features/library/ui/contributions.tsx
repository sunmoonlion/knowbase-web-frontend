'use client'

import { AskAbout } from '@/components/platform/hall-link'

import { useSearchParams } from 'next/navigation'
import { useFormatter, useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import { Link } from '@/i18n/navigation'
import { contributionLocation } from '@/lib/library-location'
import {
  useApplication,
  useApplications,
  useContributionAction,
  type Edit,
} from '../api/contributions'
import { paths } from '../model/library'
import { ContributionDetail } from './contribution-detail'
import { DraftForm } from './contribution-draft'

const link = 'inline-flex min-h-11 items-center underline text-sm'

function Loading({ error, retry }: { error: boolean; retry: () => void }): React.JSX.Element {
  const t = useTranslations('library.contributions')
  if (!error) return <p role="status">{t('loading')}</p>
  return (
    <div className="space-y-3">
      <p role="alert">{t('failed')}</p>
      <Button variant="outline" onClick={retry}>
        {t('refresh')}
      </Button>
    </div>
  )
}

function Applications({
  after,
  material,
}: {
  after: string | null
  material?: string
}): React.JSX.Element {
  const t = useTranslations('library.contributions')
  const format = useFormatter()
  const query = useApplications(after, material)
  if (query.isError || !query.data)
    return <Loading error={query.isError} retry={() => void query.refetch()} />
  const page = query.data
  return (
    <section className="min-w-0 space-y-3">
      <h2 className="font-semibold">{t(material ? 'related' : 'list')}</h2>
      {!page.items.length && <p>{t('empty')}</p>}
      <ul className="divide-y">
        {page.items.map((r) => (
          <li key={r.application} className="py-1">
            <Link
              href={paths.contributions + '?application=' + r.application}
              className="hover:bg-muted block space-y-1 rounded-md p-2 text-sm [overflow-wrap:anywhere]"
            >
              <div className="flex flex-wrap justify-between gap-2">
                <h3 className="font-semibold">{r.title}</h3>
                <span>{t('state.' + r.state)}</span>
              </div>
              <p>
                {t('version', { version: r.version })} · {t('revision', { revision: r.revision })} ·{' '}
                {format.dateTime(new Date(r.at), { dateStyle: 'medium', timeStyle: 'short' })}
              </p>
              <p className="text-xs">{t('application', { id: r.application })}</p>
            </Link>
          </li>
        ))}
      </ul>
      {page.after && (
        <Link
          className={link}
          href={paths.contributions + (material ? '' : '?after=' + page.after)}
        >
          {t(material ? 'all' : 'next')}
        </Link>
      )}
    </section>
  )
}

function Current({ id, edit }: { id: string; edit: Edit }): React.JSX.Element {
  const current = useApplication(id)
  const refresh = (): void => {
    void current.refetch()
  }
  if (current.isError || !current.data) return <Loading error={current.isError} retry={refresh} />
  return (
    <>
      <AskAbout place={{ page: 'contributions', selectors: { application: id } }} />
      <ContributionDetail
        key={current.data.preview}
        row={current.data}
        edit={edit}
        refresh={refresh}
      />
    </>
  )
}

type Session = { actor: string; csrfToken: string }
function Screen({
  actor,
  csrfToken,
  route,
}: Session & { route: ReturnType<typeof contributionLocation> }): React.JSX.Element {
  const t = useTranslations('library.contributions')
  const edit = useContributionAction(
    actor,
    csrfToken,
    route && 'operation' in route ? route.operation : undefined,
  )
  const { id, saved, issue } = edit
  const blocked = issue === 'denied' || issue === 'changed'
  const receipt = saved.data
  return (
    <div className="min-w-0 space-y-5">
      <nav className="flex flex-wrap gap-x-6">
        <Link href={paths.library()} className={link}>
          {t('library')}
        </Link>
        {(!route || !('after' in route) || route.after || id) && (
          <Link href={paths.contributions} className={link}>
            {t('all')}
          </Link>
        )}
      </nav>
      {issue && (
        <div role="alert" className="space-y-2">
          <p>{t('error.' + issue)}</p>
          {blocked && (
            <Button onClick={() => window.location.reload()} variant="outline">
              {t('refresh')}
            </Button>
          )}
        </div>
      )}
      {edit.busy && <p role="status">{t('saving')}</p>}
      {id && (
        <section
          className="min-w-0 space-y-2 rounded-lg border p-4 text-sm [overflow-wrap:anywhere]"
          aria-label={t('receipt')}
        >
          <p>{t('operation', { id })}</p>
          {!receipt && !saved.isError && <p role="status">{t('lookup')}</p>}
          {saved.isError && (
            <div role="alert">
              <p>{t('unknown')}</p>
              <Button
                className="mt-2 min-h-11"
                disabled={saved.isFetching}
                variant="outline"
                onClick={() => void saved.refetch()}
              >
                {t('checkId')}
              </Button>
            </div>
          )}
          {receipt && (
            <div role="status">
              <p>
                {t('recorded', { state: t('state.' + receipt.state), revision: receipt.revision })}
              </p>
              <p className="text-xs">{t('application', { id: receipt.application })}</p>
            </div>
          )}
        </section>
      )}
      {!blocked &&
        (!route ? (
          <p role="alert">{t('error.invalid')}</p>
        ) : id ? (
          receipt && <Current id={receipt.application} edit={edit} />
        ) : 'application' in route ? (
          <Current id={route.application} edit={edit} />
        ) : 'material' in route ? (
          <>
            <DraftForm {...route} edit={edit} />
            <Applications after={null} material={route.material} />
          </>
        ) : 'after' in route ? (
          <Applications after={route.after} />
        ) : null)}
    </div>
  )
}
export function Contributions(session: Session): React.JSX.Element {
  const search = useSearchParams()
  return (
    <Screen
      key={session.actor + search.toString()}
      {...session}
      route={contributionLocation(search)}
    />
  )
}
