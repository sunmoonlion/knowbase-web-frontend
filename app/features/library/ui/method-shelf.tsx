'use client'

import { useTranslations } from 'next-intl'
import { useState } from 'react'

import { CrossAppLink } from '@/components/common/cross-app-link'
import { Button } from '@/components/ui/button'
import { AssetPages } from './asset-pages'
import type { MethodKind } from '@/contracts/library'
import { Link } from '@/i18n/navigation'

import { useHeldMethod, useMethods } from '../api/library'

export function methodLink(kind: MethodKind, id?: string) {
  const params = new URLSearchParams({ method_kind: kind })
  if (id) params.set('method_holding', id)
  return '/library?' + params
}

type Props = { kind: MethodKind; selected: string | null }

function MethodDetail({ kind, selected }: Props) {
  const t = useTranslations('library.methods')
  const result = useHeldMethod(kind, selected)
  const item = result.isSuccess && !result.isFetching ? result.data : null
  return (
    <section className="min-w-0 space-y-3 rounded-xl border p-4 text-sm [overflow-wrap:anywhere]">
      <Link className="text-primary underline" href={methodLink(kind)}>
        {t('close')}
      </Link>
      {result.isError ? (
        <p role="alert">
          {t('missing')}{' '}
          <Button variant="outline" onClick={() => void result.refetch()}>
            {t('retry')}
          </Button>
        </p>
      ) : !item ? (
        <p role="status">{t('loading')}</p>
      ) : (
        <>
          <h2 className="text-lg font-semibold">
            {item.title} · v{item.version}
          </h2>
          <p>{item.purpose}</p>
          <p>
            {t('source')} · {item.sources.map((s) => t(s)).join(' / ')}
          </p>
          <p className="bg-muted rounded-lg p-3">{t('rights')}</p>
          <dl className="space-y-3">
            {(['inputs', 'outputs', 'conditions'] as const).map((key) => (
              <div key={key}>
                <dt className="font-semibold">{t(key)}</dt>
                <dd>
                  {item[key].length ? (
                    <ul className="list-disc ps-5">
                      {item[key].map((text, i) => (
                        <li key={i}>{text}</li>
                      ))}
                    </ul>
                  ) : (
                    t('absent')
                  )}
                </dd>
              </div>
            ))}
            <div>
              <dt className="font-semibold">{t('digest')}</dt>
              <dd className="font-mono text-xs">{item.digest}</dd>
            </div>
          </dl>
        </>
      )}
    </section>
  )
}

export function MethodShelf({
  kind,
  selected,
  query,
  clearSearch,
}: Props & { query: string; clearSearch: () => void }) {
  const t = useTranslations('library.methods')
  const [source, setSource] = useState('')
  const [order, setOrder] = useState('recent')
  const results = useMethods(kind, query, source, order)
  const select = 'h-10 max-w-full rounded-lg border border-input bg-background px-2'
  const page = results.data
  const filtered = !!(source || query)
  return (
    <div className="grid min-w-0 items-start gap-4 text-sm lg:grid-cols-2">
      {selected && <MethodDetail kind={kind} selected={selected} />}
      <section
        className={
          'min-w-0 space-y-3 ' + (selected ? 'lg:col-start-1 lg:row-start-1' : 'lg:col-span-2')
        }
      >
        <div className="flex flex-wrap gap-2">
          <select
            aria-label={t('source')}
            value={source}
            onChange={(e) => setSource(e.target.value)}
            className={select}
          >
            <option value="">{t('all')}</option>
            <option value="author">{t('author')}</option>
            <option value="market">{t('market')}</option>
          </select>
          <select
            aria-label={t('order')}
            value={order}
            onChange={(e) => setOrder(e.target.value)}
            className={select}
          >
            <option value="recent">{t('recent')}</option>
            <option value="name">{t('name')}</option>
          </select>
        </div>
        {results.isError ? (
          <p role="alert">
            {t('unavailable')}{' '}
            <Button variant="outline" onClick={() => void results.refetch()}>
              {t('retry')}
            </Button>
          </p>
        ) : !page ? (
          <p role="status">{t('loading')}</p>
        ) : (
          <>
            <p role="status">
              {page.total
                ? t('total', { count: page.total })
                : filtered
                  ? t('empty')
                  : t(kind === 'tool' ? 'noTools' : 'noExperts')}
            </p>
            {!page.total && filtered ? (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setSource('')
                  if (query) clearSearch()
                }}
              >
                {t('clearAll')}
              </Button>
            ) : (
              !selected && (
                <div className="flex flex-wrap items-center gap-3">
                  <CrossAppLink
                    to="knowlab.studio"
                    values={{ method_kind: kind }}
                    fallback={<span>{t('studioMissing')}</span>}
                    className="text-primary py-2 underline"
                  >
                    {t('create')}
                  </CrossAppLink>
                  <CrossAppLink
                    to="knowmart.knowbots"
                    values={{ kind }}
                    fallback={<span>{t('marketMissing')}</span>}
                    className="text-primary py-2 underline"
                  >
                    {t('findMethod')}
                  </CrossAppLink>
                </div>
              )
            )}
            <ul className="space-y-2">
              {page.items.map((item) => (
                <li
                  key={item.id}
                  className="space-y-1 rounded-xl border p-3 [overflow-wrap:anywhere]"
                >
                  {item.conflict ? (
                    <p>
                      {item.title} · v{item.version} · {t('conflict')}
                    </p>
                  ) : (
                    <Link
                      className="text-primary inline-block py-1 font-semibold underline"
                      aria-current={selected === item.id ? 'page' : undefined}
                      href={methodLink(kind, item.id)}
                    >
                      {item.title} · v{item.version}
                    </Link>
                  )}
                  <p>{item.purpose}</p>
                  <p className="text-muted-foreground text-xs">
                    {item.sources.map((s) => t(s)).join(' / ')} · {item.digest.slice(7, 19)}
                  </p>
                </li>
              ))}
            </ul>
            <AssetPages pages={results} />
          </>
        )}
      </section>
    </div>
  )
}
