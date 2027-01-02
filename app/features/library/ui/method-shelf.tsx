'use client'

import { useTranslations } from 'next-intl'
import { useState, useImperativeHandle, type Ref } from 'react'
import { paths, type ShelfView } from '../model/library'

import { CrossAppLink } from '@/components/common/cross-app-link'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { AssetPages } from './asset-pages'
import { methodLink } from '@/lib/library-location'
import type { MethodKind } from '@/contracts/library'
import { Link } from '@/i18n/navigation'

import { selection, selectedPaths, type MethodAssignment } from '@/contracts/specialty'
import { useHeldMethod, useMethods, useVocabulary } from '../api/library'

type Props = { kind: MethodKind; selected: string | null }

function HeldVersions({ kind, methodId, selected }: Props & { methodId: string }) {
  const t = useTranslations('library.methods')
  const versions = useMethods(kind, { methodId, limit: 8 })
  if (versions.isError)
    return (
      <p role="alert">
        {t('unavailable')}{' '}
        <Button variant="outline" onClick={() => void versions.refetch()}>
          {t('retry')}
        </Button>
      </p>
    )
  if (!versions.data) return <p role="status">{t('loading')}</p>
  return (
    <nav aria-label={t('editions')} className="flex flex-wrap items-center gap-2">
      {versions.data.items.map((v) =>
        v.conflict ? (
          <span key={v.id}>
            v{v.version} · {t('conflict')}
          </span>
        ) : (
          <Link
            key={v.id}
            href={methodLink(kind, v.id)}
            aria-current={selected === v.id ? 'page' : undefined}
            className="rounded border px-3 py-2 underline aria-[current=page]:font-bold"
          >
            v{v.version}
          </Link>
        ),
      )}
      <AssetPages pages={versions} />
    </nav>
  )
}

function Assignment({ value }: { value: MethodAssignment | null }) {
  const t = useTranslations('library.methods')
  const { data: v } = useVocabulary(!!value)
  if (!value) return <p>{t('checkTags')}</p>
  const saved = value.paths.join(' · ') || t('noTags')
  const current = v ? selectedPaths(selection(value), v).join(' · ') || t('noTags') : null
  return (
    <div>
      {current && <p>{current}</p>}
      {(!v || v.classification_revision !== value.classification_revision) && (
        <p>
          {t('original', { revision: value.classification_revision })} · {saved}
        </p>
      )}
    </div>
  )
}

function MethodDetail({ kind, selected }: Props): React.JSX.Element {
  const [show, setShow] = useState(false)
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
          <Button variant="outline" aria-expanded={show} onClick={() => setShow(!show)}>
            {t('editions')}
          </Button>
          {show && <HeldVersions kind={kind} methodId={item.method_id} selected={item.id} />}
          <p>{item.purpose}</p>
          <Assignment value={item.classification} />
          {item.sources.includes('author') && (
            <CrossAppLink
              className="inline-flex min-h-11 items-center underline"
              to="knowlab.frozen"
              values={{ method: item.method_id, frozen: String(item.version) }}
              fallback={<span>{t('noStudio')}</span>}
            >
              {t('editTags')}
            </CrossAppLink>
          )}
          <p>
            {t('source')} · {item.sources.map((s) => t(s)).join(' / ')}
          </p>
          <p className="bg-muted rounded-lg p-3">{t('rights')}</p>
          <Link
            className="inline-flex min-h-11 items-center underline"
            href={paths.consents + '?view=received&authorization_id=' + item.id}
          >
            {t('origins')}
          </Link>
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
  classification,
  clearSearch,
  view,
  resume,
}: Props & {
  query: string
  classification: string | null
  clearSearch: () => void
  view: Ref<ShelfView>
  resume: ShelfView | null
}) {
  const initial = resume?.kind === kind ? resume : null
  const t = useTranslations('library.methods')
  const [source, setSource] = useState(initial?.source ?? '')
  const [order, setOrder] = useState(initial?.order ?? 'recent')
  const [draft, setDraft] = useState(initial?.draft ?? '')
  const [version, setVersion] = useState<number | undefined>(initial?.version)
  const results = useMethods(kind, {
    query,
    source,
    order,
    version,
    classification,
    resume: initial?.page,
  })
  useImperativeHandle(view, () => ({ kind, order, source, draft, version, page: results.position }))
  const select = 'h-10 max-w-full rounded-lg border border-input bg-background px-2'
  const page = results.data
  const filtered = !!(source || query || version || classification)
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
          <form
            className="flex flex-wrap gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              setVersion(draft ? Number(draft) : undefined)
            }}
          >
            <Input
              aria-label={t('version')}
              placeholder={t('version')}
              type="number"
              inputMode="numeric"
              min={1}
              max={2147483647}
              step={1}
              className="w-36"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
            />
            <Button type="submit" variant="outline">
              {t('byVersion')}
            </Button>
            {version !== undefined && (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setDraft('')
                  setVersion(undefined)
                }}
              >
                {t('clearVersion', { version })}
              </Button>
            )}
          </form>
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
            {!!page.classification_pending && (
              <p>{t('pendingTags', { count: page.classification_pending })}</p>
            )}
            {!page.total && filtered ? (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setSource('')
                  setDraft('')
                  setVersion(undefined)
                  if (query || classification) clearSearch()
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
