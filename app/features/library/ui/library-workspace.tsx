'use client'

import { useQueries } from '@tanstack/react-query'
import { useSearchParams } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { useMemo, useState } from 'react'

import { libraryLocation } from '@/lib/library-location'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Link, useRouter } from '@/i18n/navigation'

import {
  impactQuery,
  useAccount,
  useEntries,
  useEntry,
  useLibraryActions,
  useUsage,
  useVocabulary,
} from '../api/library'
import {
  DISPLAY_APPS,
  EMPTY_FILTERS,
  applyFilters,
  categoriesOf,
  countsByCategory,
  formatBytes,
  parseUse,
  paths,
  unconfirmedCount,
  usagePercent,
  yearsOf,
  type Filters,
} from '../model/library'
import { MethodShelf, methodLink } from './method-shelf'
import { DisplayChange, ResumeDisplay } from './display-change'
import { ErrorNote } from './error-note'
import { ImpactList, MaterialDetail } from './material-detail'

const selectClass = 'h-8 rounded-lg border border-input bg-transparent px-2 text-sm'

export function LibraryWorkspace({ csrfToken }: { csrfToken: string }) {
  const search = useSearchParams()
  const location = libraryLocation(search)
  const t = useTranslations('library.methods')
  const kind = location?.kind
  return (
    <div className="space-y-4">
      <nav aria-label={t('assets')} className="flex flex-wrap gap-1">
        {(['knowledge', 'tool', 'expert'] as const).map((type) => (
          <Link
            key={type}
            href={type === 'knowledge' ? paths.library() : methodLink(type)}
            aria-current={type === (kind ?? 'knowledge') ? 'page' : undefined}
            className="hover:bg-muted aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground rounded-lg px-3 py-2 text-sm font-medium"
          >
            {t(type)}
          </Link>
        ))}
      </nav>
      {kind ? (
        <MethodShelf key={kind} kind={kind} selected={location.method} />
      ) : !location && (search.has('method_holding') || search.has('method_kind')) ? (
        <p role="alert">{t('missing')}</p>
      ) : (
        <KnowledgeShelf csrfToken={csrfToken} />
      )}
    </div>
  )
}

function KnowledgeShelf({ csrfToken }: { csrfToken: string }) {
  const t = useTranslations('library.shelf')
  const tc = useTranslations('library.categories')
  const router = useRouter()
  const search = useSearchParams()
  const location = libraryLocation(search)
  const category = location?.category ?? null
  const selected = location?.material ?? null
  const version = location?.version ?? null
  const pinned = useEntry(selected, version, location?.holding ?? null)
  const entries = useEntries()
  const vocabulary = useVocabulary()
  const usage = useUsage()
  const account = useAccount()
  const actions = useLibraryActions(csrfToken)
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS)
  const [selectedIds, setChecked] = useState<string[]>([])

  const all = useMemo(() => entries.data ?? [], [entries.data])
  const shown = useMemo(() => {
    const entries = applyFilters(all, category, filters)
    return [
      ...new Map(
        entries.map((e) => [e.material.material_id + ':' + e.version.version_no, e]),
      ).values(),
    ]
  }, [all, category, filters])
  const pickedIds = new Set(selectedIds)
  const rowKey = (entry: (typeof shown)[number]) =>
    entry.material.material_id + ':' + entry.version.version_no
  const selectedRows = shown.filter((e) => pickedIds.has(rowKey(e)))
  const checked = [...new Set(selectedRows.map((e) => e.material.material_id))]
  const targets = selectedRows.map((e) => ({
    material_id: e.material.material_id,
    version_no: e.version.version_no,
    name: e.material.name,
  }))
  const [reviewIds, setReviewIds] = useState<string[]>([])
  const reviewing =
    reviewIds.length > 0 &&
    reviewIds.length === checked.length &&
    reviewIds.every((id) => checked.includes(id))
  const impacts = useQueries({ queries: reviewing ? reviewIds.map(impactQuery) : [] })
  const [deleting, setDeleting] = useState(false)
  const counts = countsByCategory(all)
  const matches = selected ? all.filter((e) => e.material.material_id === selected) : []
  const ambiguous = !version && new Set(matches.map(rowKey)).size > 1
  const candidate = version ? pinned.data : matches[0]
  const current =
    entries.isSuccess && matches.length > 0 && !ambiguous && !pinned.isError ? candidate : null
  const unconfirmed = unconfirmedCount(all)
  const go = (nextCategory: string | null, material: string | null, versionNo?: number) =>
    router.replace(paths.library(nextCategory, material, versionNo))
  const set = (patch: Partial<Filters>) => setFilters({ ...filters, ...patch })

  async function removeChecked() {
    if (deleting || !reviewing || !impacts.every((q) => q.isSuccess && !q.isFetching)) return
    setDeleting(true)
    setReviewIds([])
    try {
      for (const id of checked) {
        await actions.remove.mutateAsync({ id })
        setChecked((ids) => ids.filter((other) => !other.startsWith(id + ':')))
      }
    } catch {
      // The mutation supplies the error for ErrorNote and successful items are already unchecked.
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div className="space-y-5">
      <ResumeDisplay />
      {usage.data ? (
        <section aria-label={t('space')} className="space-y-1">
          <div className="flex justify-between text-xs">
            <span>{t('space')}</span>
            <span>
              {formatBytes(usage.data.bytes_used)} / {formatBytes(usage.data.quota_bytes)}
            </span>
          </div>
          <div className="bg-muted h-1.5 overflow-hidden rounded">
            <div
              className="bg-primary h-full"
              style={{ width: `${usagePercent(usage.data.bytes_used, usage.data.quota_bytes)}%` }}
            />
          </div>
        </section>
      ) : null}

      {account.data && !account.data.seen ? (
        <section className="space-y-2 rounded-lg border border-sky-200 bg-sky-50 p-4 text-sm text-sky-950">
          <p className="font-medium">{t('defaultTitle')}</p>
          <p>{t('defaultExplain')}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              onClick={() => actions.acknowledge.mutate({ defaultDisplay: true })}
            >
              {t('defaultKeep')}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => actions.acknowledge.mutate({ defaultDisplay: false })}
            >
              {t('defaultOff')}
            </Button>
          </div>
          <ErrorNote error={actions.acknowledge.error} />
        </section>
      ) : null}

      {unconfirmed > 0 ? (
        <section className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm">
          <span>{t('unconfirmedHint', { count: unconfirmed })}</span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => set({ unconfirmed: true })}
          >
            {t('unconfirmedShow')}
          </Button>
        </section>
      ) : null}

      <nav aria-label={t('categories')} className="flex flex-wrap gap-1 border-b">
        {[null, ...categoriesOf(all)].map((code) => (
          <button
            key={code ?? 'all'}
            type="button"
            aria-current={code === category ? 'page' : undefined}
            className={`-mb-px border-b-2 px-3 py-2 text-sm ${
              code === category ? 'border-primary font-medium' : 'border-transparent'
            }`}
            onClick={() => go(code, null)}
          >
            {code === null ? t('all') : tc.has(code) ? tc(code) : code}
            <span className="text-muted-foreground ml-1 text-xs">
              {code === null ? all.length : (counts[code] ?? 0)}
            </span>
          </button>
        ))}
        <div className="flex-1" />
        <Link href={paths.upload} className="text-primary self-center px-2 text-sm underline">
          {t('upload')}
        </Link>
      </nav>

      <section aria-label={t('filters')} className="flex flex-wrap items-end gap-2 text-sm">
        <Input
          className="w-40"
          aria-label={t('filterSubject')}
          placeholder={t('filterSubject')}
          value={filters.subject}
          onChange={(event) => set({ subject: event.target.value })}
        />
        <select
          className={selectClass}
          aria-label={t('filterClass')}
          value={filters.docClass}
          onChange={(event) => set({ docClass: event.target.value, docType: '' })}
        >
          <option value="">{t('filterClass')}</option>
          {Object.entries(vocabulary.data?.doc_classes ?? {}).map(([code, item]) => (
            <option key={code} value={code}>
              {item.name}
            </option>
          ))}
        </select>
        <select
          className={selectClass}
          aria-label={t('filterType')}
          value={filters.docType}
          onChange={(event) => set({ docType: event.target.value })}
        >
          <option value="">{t('filterType')}</option>
          {Object.entries(vocabulary.data?.doc_types ?? {})
            .filter(([, type]) => !filters.docClass || type.class === filters.docClass)
            .map(([code, type]) => (
              <option key={code} value={code}>
                {type.name}
              </option>
            ))}
        </select>
        <select
          className={selectClass}
          aria-label={t('filterYear')}
          value={filters.year}
          onChange={(event) => set({ year: event.target.value })}
        >
          <option value="">{t('filterYear')}</option>
          {yearsOf(all).map((year) => (
            <option key={year} value={year}>
              {year}
            </option>
          ))}
        </select>
        <select
          className={selectClass}
          aria-label={t('filterShown')}
          value={filters.shownTo}
          onChange={(event) => set({ shownTo: event.target.value })}
        >
          <option value="">{t('filterShown')}</option>
          {DISPLAY_APPS.map((app) => (
            <option key={app} value={`app:${app}`}>
              {app}
            </option>
          ))}
          <option value="market">{t('use.market')}</option>
          <option value="none">{t('shownNowhere')}</option>
        </select>
        <label className="inline-flex items-center gap-1">
          <input
            type="checkbox"
            checked={filters.unconfirmed}
            onChange={(event) => set({ unconfirmed: event.target.checked })}
          />
          {t('filterUnconfirmed')}
        </label>
        <Button type="button" size="sm" variant="ghost" onClick={() => setFilters(EMPTY_FILTERS)}>
          {t('clear')}
        </Button>
      </section>

      {checked.length ? (
        <section className="bg-muted flex flex-wrap items-center gap-2 rounded-lg p-2 text-sm">
          <span>{t('checked', { count: selectedRows.length })}</span>
          <DisplayChange
            rows={targets}
            key={selectedRows.map(rowKey).join(',')}
            csrfToken={csrfToken}
          />
          <Button
            type="button"
            size="xs"
            variant="destructive"
            disabled={deleting || reviewing}
            onClick={() => setReviewIds(checked)}
          >
            {t('bulkDelete')}
          </Button>
          {reviewing && (
            <div className="w-full space-y-2">
              <p>{t('bulkDeleteConfirm', { count: reviewIds.length })}</p>
              {impacts.map((q, i) => (
                <div key={reviewIds[i]}>
                  <strong>
                    {shown.find((e) => e.material.material_id === reviewIds[i])?.material.name}
                  </strong>
                  {q.data && <ImpactList impact={q.data} />}
                  <ErrorNote error={q.error} />
                </div>
              ))}
              <Button
                type="button"
                variant="destructive"
                disabled={!impacts.every((q) => q.isSuccess && !q.isFetching)}
                onClick={removeChecked}
              >
                {t('confirmDelete')}
              </Button>
              <Button type="button" variant="ghost" onClick={() => setReviewIds([])}>
                {t('cancelDelete')}
              </Button>
            </div>
          )}
          <ErrorNote error={actions.remove.error} />
        </section>
      ) : null}

      <div className={current ? 'grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]' : ''}>
        <section aria-label={t('title')} className="overflow-x-auto">
          {entries.isPending ? <p className="text-sm">{t('loading')}</p> : null}
          <ErrorNote error={entries.error} />
          {entries.data && shown.length === 0 ? (
            <p className="text-muted-foreground py-8 text-center text-sm">
              {all.length === 0 ? t('empty') : t('noMatch')}
            </p>
          ) : null}
          {shown.length ? (
            <table className="w-full text-sm">
              <thead className="text-muted-foreground text-left text-xs">
                <tr>
                  <th className="w-6 p-2">
                    <input
                      type="checkbox"
                      aria-label={t('checkAll')}
                      checked={selectedRows.length > 0 && selectedRows.length === shown.length}
                      onChange={(event) =>
                        setChecked(event.target.checked ? shown.map(rowKey) : [])
                      }
                    />
                  </th>
                  <th className="p-2">{t('name')}</th>
                  <th className="p-2">{t('description')}</th>
                  <th className="p-2">{t('status')}</th>
                  <th className="p-2">{t('license')}</th>
                  <th className="p-2">{t('size')}</th>
                  <th className="p-2">{t('shown')}</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((entry) => {
                  const d = entry.material.description
                  const id = entry.material.material_id
                  const typeName = d.doc_type
                    ? (vocabulary.data?.doc_types[d.doc_type]?.name ?? d.doc_type)
                    : null
                  return (
                    <tr
                      key={rowKey(entry)}
                      className={`border-t ${current && rowKey(entry) === rowKey(current) ? 'bg-muted/60' : ''}`}
                    >
                      <td className="p-2">
                        <input
                          type="checkbox"
                          aria-label={entry.material.name}
                          checked={pickedIds.has(rowKey(entry))}
                          onChange={(event) =>
                            setChecked(
                              event.target.checked
                                ? [...selectedIds, rowKey(entry)]
                                : selectedIds.filter((x) => x !== rowKey(entry)),
                            )
                          }
                        />
                      </td>
                      <td className="p-2">
                        <button
                          type="button"
                          className="text-left font-medium break-all hover:underline"
                          onClick={() => go(category, id, entry.version.version_no)}
                        >
                          {entry.material.name}
                        </button>{' '}
                        <span className="text-xs">v{entry.version.version_no}</span>
                        <span className="text-muted-foreground block text-xs">
                          {t(`origin.${entry.material.content_origin}`)}
                          {' · '}
                          {t('versionCount', { count: entry.material.current_version })}
                        </span>
                      </td>
                      <td className="p-2 text-xs">
                        {[d.subject, typeName, d.period_end ?? d.disclosed_on, d.data_format]
                          .filter(Boolean)
                          .join(' · ') || t('noDescription')}
                      </td>
                      <td className="p-2 text-xs">
                        {d.status === 'unconfirmed' ? (
                          <span className="rounded bg-amber-100 px-1 text-amber-900">
                            {t('statusUnconfirmed')}
                          </span>
                        ) : (
                          t(`statusName.${d.status}`)
                        )}
                      </td>
                      <td className="p-2 text-xs">{t(`licenseName.${entry.holding.license}`)}</td>
                      <td className="p-2 text-xs">{formatBytes(entry.version.size_bytes)}</td>
                      <td className="p-2">
                        <div className="flex flex-wrap gap-1">
                          {entry.shown.map((use) => (
                            <UseTag key={use} use={use} />
                          ))}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          ) : null}
        </section>
        {current && vocabulary.data ? (
          <aside className="min-w-0 lg:border-l lg:pl-6">
            <MaterialDetail
              key={rowKey(current)}
              entry={current}
              vocabulary={vocabulary.data}
              csrfToken={csrfToken}
              onClose={() => go(category, null)}
            />
          </aside>
        ) : null}
        {!location || (selected && entries.isSuccess && !current && !pinned.isFetching) ? (
          <p role="status" className="text-muted-foreground text-sm">
            {t(ambiguous ? 'chooseVersion' : 'notFound')}
          </p>
        ) : null}
      </div>
    </div>
  )
}

function UseTag({ use }: { use: string }) {
  const t = useTranslations('library.shelf.use')
  const parsed = parseUse(use)
  const label =
    parsed.kind === 'app'
      ? parsed.app
      : parsed.kind === 'market'
        ? t('market')
        : parsed.kind === 'expert'
          ? parsed.version
            ? t('frozenExpert', { expert: parsed.expert, version: parsed.version })
            : t('expert', { expert: parsed.expert })
          : parsed.use
  return <span className="bg-muted rounded px-1.5 py-0.5 text-[0.7rem]">{label}</span>
}
