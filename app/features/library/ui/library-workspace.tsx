'use client'
import { classificationCriteria, type SearchGroup } from '@/contracts/specialty'

import { useQueries } from '@tanstack/react-query'
import { useSearchParams } from 'next/navigation'
import { useTranslations } from 'next-intl'
import {
  useState,
  useRef,
  useEffect,
  useSyncExternalStore,
  useImperativeHandle,
  startTransition,
  type Ref,
} from 'react'

import { libraryLocation } from '@/lib/library-location'
import { CrossAppLink } from '@/components/common/cross-app-link'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Link, useRouter } from '@/i18n/navigation'

import {
  impactQuery,
  usePreference,
  useEntries,
  useEntry,
  useLibraryActions,
  useUsage,
  useVersions,
  useVocabulary,
} from '../api/library'
import {
  EMPTY_FILTERS,
  formatBytes,
  paths,
  usagePercent,
  type Filters,
  type ShelfView,
} from '../model/library'
import { ShelfFilters } from './shelf-filters'
import { ShelfResults, rowKey, targetOf } from './shelf-results'
import { ReadingOffers } from './reading-reference'
import { MarkActions } from './reading-marks'
import { FavoritePanel } from './favorite-panel'
import { LibraryFolders, type FolderDrag } from './library-folders'
import { useAssetFilters, type ResearchFilter } from './asset-filters'
import { AssetSearch } from './asset-search'
import { AssetPages } from './asset-pages'
import { MethodShelf } from './method-shelf'
import { DescriptionSession } from './description-review'
import { OrganizationDesk } from './organization'
import { DisplayChange, DisplaySession } from './display-change'
import { ErrorNote } from './error-note'
import { CorrectionPanel } from './correction-panel'
import { ImpactList, MaterialDetail } from './material-detail'

const selectClass = 'h-8 rounded-lg border border-input bg-transparent px-2 text-sm'

export function useLibraryWorkspace(csrfToken: string) {
  const search = useSearchParams()
  const location = libraryLocation(search)
  const t = useTranslations('library.methods')
  const router = useRouter()
  const [draft, setDraft] = useState('')
  const [query, setQuery] = useState('')
  const [grouped, setGrouped] = useState(false)
  const [groups, setGroups] = useState<SearchGroup[] | null>(null)
  const criteria = classificationCriteria(groups, true)
  const methodCriteria = classificationCriteria(groups)
  const knowledge = criteria && JSON.stringify(criteria)
  const methods = methodCriteria && JSON.stringify(methodCriteria)
  function resetFilters() {
    setGroups(null)
    clearHere()
  }
  const view = useRef<ShelfView>(null)
  const [origin, setOrigin] = useState<{
    href: string
    view: ShelfView | null
    groups: SearchGroup[] | null
    grouped: boolean
  }>()
  const [resume, setResume] = useState<ShelfView | null>(null)
  function clearHere() {
    setDraft('')
    setQuery('')
    setGrouped(false)
    setOrigin(undefined)
    setResume(null)
  }
  function clear() {
    startTransition(() => {
      clearHere()
      if (origin) {
        setGroups(origin.groups)
        setGrouped(origin.grouped)
        setResume(origin.view)
        router.replace(origin.href)
      }
    })
  }
  const kind = location?.kind
  const { toolbar, industry } = useAssetFilters(groups, (next, browse) => {
    setGroups(next)
    const shelf = view.current
    // 资料筛选收窄当前列表。行业树是跨三栏浏览入口。
    if (!browse && shelf?.kind === 'knowledge' && (shelf.filtered || next?.some((g) => g.industry)))
      return
    setResume(null)
    setGrouped(!!next || !!query)
  })
  const page = useTranslations('pages.library')
  const searchBar = (
    <form
      role="search"
      className="flex flex-wrap items-center gap-2"
      onSubmit={(event) => {
        event.preventDefault()
        const text = draft.trim()
        if (!text) {
          if (query) clear()
          return
        }
        if (!query) {
          setOrigin({
            href: '/library' + (search.size ? '?' + search : ''),
            view: view.current,
            groups,
            grouped,
          })
          setResume(null)
        }
        setQuery(text)
        setGrouped(true)
      }}
    >
      <Input
        type="search"
        className="min-w-36 flex-1"
        maxLength={200}
        value={draft}
        onChange={(event) => {
          const value = event.target.value
          if (!value && query) clear()
          else setDraft(value)
        }}
        aria-label={t('hint')}
        placeholder={t('hint')}
      />
      <Button type="submit">{t('search')}</Button>
      {query && (
        <Button type="button" variant="outline" onClick={clear}>
          {t('clearSearch')}
        </Button>
      )}
    </form>
  )
  return {
    search: searchBar,
    activeAsset: grouped ? undefined : (kind ?? 'knowledge'),
    onSwitch: () => {
      setGrouped(false)
      setResume(null)
    },
    content: (
      <div className="mx-auto w-full max-w-7xl px-4 py-4 sm:px-6">
        {!search.has('correction') && toolbar}
        <h1 className="text-xl font-semibold tracking-tight">{page('title')}</h1>
        <p className="text-muted-foreground mt-1 mb-4 text-sm">{page('lead')}</p>
        <ReadingOffers csrfToken={csrfToken} initial={location?.readingOperation ?? null}>
          <MarkActions csrfToken={csrfToken} initial={location?.markOperation ?? null}>
            {grouped ? (
              <AssetSearch
                knowledgeFilter={knowledge}
                methodFilter={methods}
                query={query}
                open={() => setGrouped(false)}
              />
            ) : search.has('correction') ? (
              <CorrectionPanel
                key={location?.correction}
                event={location?.correction}
                csrfToken={csrfToken}
              />
            ) : kind ? (
              <MethodShelf
                classification={methods}
                clearSearch={resetFilters}
                key={kind + (query ? '-search' : '')}
                view={view}
                resume={resume}
                kind={kind}
                query={query}
                selected={location.method}
              />
            ) : !location && (search.has('method_holding') || search.has('method_kind')) ? (
              <p role="alert">{t('missing')}</p>
            ) : (
              <KnowledgeShelf
                key={query ? 'search' : 'browse'}
                view={view}
                resume={resume}
                industry={industry}
                classification={knowledge}
                clearSearch={resetFilters}
                csrfToken={csrfToken}
                query={query}
              />
            )}
          </MarkActions>
        </ReadingOffers>
      </div>
    ),
  } as const
}

function VersionChoices({ id, category }: { id: string; category: string | null }) {
  const folder = libraryLocation(useSearchParams())?.folder
  const versions = useVersions(id)
  const t = useTranslations('library.shelf')
  return (
    <div className="flex flex-wrap gap-3 py-3 text-sm">
      <p role="status">{t(versions.isError ? 'notFound' : 'chooseVersion')}</p>
      {versions.isSuccess &&
        versions.data.map((v) => (
          <Link
            className="text-primary underline"
            key={v.version_no}
            href={paths.library(category, id, v.version_no, folder)}
          >
            v{v.version_no}
          </Link>
        ))}
    </div>
  )
}

function showActions(target: HTMLElement | null): void {
  target?.focus({ preventScroll: true })
  target?.scrollIntoView?.({ block: 'center' })
}

function subscribeScreen(callback: () => void) {
  const screen = window.matchMedia?.('(max-width: 639px)')
  screen?.addEventListener('change', callback)
  return () => screen?.removeEventListener('change', callback)
}

function KnowledgeShelf({
  view,
  resume,
  csrfToken,
  query,
  classification,
  industry,
  clearSearch,
}: {
  classification: string | null
  industry: ResearchFilter
  csrfToken: string
  query: string
  clearSearch: () => void
  view: Ref<ShelfView>
  resume: ShelfView | null
}) {
  const initial = resume?.kind === 'knowledge' ? resume : null
  const t = useTranslations('library.shelf')
  const router = useRouter()
  const search = useSearchParams()
  const location = libraryLocation(search)
  const category = location?.category ?? null
  const [browse, setBrowse] = useState(initial?.mode ?? 'directory')
  const mode = location?.folderOperation ? 'directory' : browse
  const byType = mode === 'categories'
  const activeFolder = byType ? null : (location?.folder ?? null)
  const dragged = useRef<FolderDrag | null>(null)
  const selected = location?.material ?? null
  const version = location?.version ?? null
  const pinned = useEntry(selected, version, location?.holding ?? null)
  const vocabulary = useVocabulary()
  const usage = useUsage()
  const visibility = usePreference()
  const actions = useLibraryActions(csrfToken)
  const [conditions, setConditions] = useState(
    initial?.conditions ?? {
      directory: EMPTY_FILTERS,
      categories: EMPTY_FILTERS,
    },
  )
  const filters = conditions[mode]
  const [scope, setScope] = useState(classification)
  const [selectedIds, setChecked] = useState<string[]>([])

  const filtered = !!(
    category ||
    activeFolder ||
    query ||
    classification ||
    Object.values(filters).some(Boolean)
  )
  const [order, setOrder] = useState(initial?.order ?? 'recent')
  const entries = useEntries(
    {
      order,
      folder: activeFolder,
      category,
      q: query,
      subject: filters.subject.trim(),
      basis: filters.basis,
      topic: filters.topic,
      classification,
      data_format: filters.dataFormat,
      attributes: filters.attributes ? JSON.stringify(filters.attributes) : null,
      doc_class: filters.docClass,
      doc_type: filters.docType,
      year: filters.year,
      shown_to: filters.shownTo,
      unconfirmed: filters.unconfirmed ? 'true' : null,
    },
    initial?.page,
  )
  const shown = entries.data?.items ?? []
  const folders = useRef<HTMLDivElement>(null)
  const batch = useRef<HTMLElement>(null)
  const pickedIds = new Set(selectedIds)
  const selectedRows = shown.filter((e) => pickedIds.has(rowKey(e)))
  const checked = [...new Set(selectedRows.map((e) => e.material.material_id))]
  const targets = selectedRows.map(targetOf)
  const [reviewIds, setReviewIds] = useState<string[]>([])
  if (scope !== classification) {
    setScope(classification)
    resetSelection()
  }
  const reviewing =
    reviewIds.length > 0 &&
    reviewIds.length === checked.length &&
    reviewIds.every((id) => checked.includes(id))
  const impacts = useQueries({ queries: reviewing ? reviewIds.map(impactQuery) : [] })
  const [deleting, setDeleting] = useState(false)
  const ambiguous = !version && pinned.isSuccess && pinned.data.visible_version_count > 1
  const current = pinned.isSuccess && !ambiguous ? pinned.data : null
  const narrow = useSyncExternalStore(
    subscribeScreen,
    () => window.matchMedia?.('(max-width: 639px)').matches ?? false,
    () => false,
  )
  const [preference, choose] = useState<boolean | null>(initial?.preference ?? null)
  useImperativeHandle(view, () => ({
    kind: 'knowledge' as const,
    filtered: byType || filtered,
    mode,
    conditions,
    order,
    preference,
    page: entries.position,
  }))
  const cards = preference ?? narrow
  const anchor = useRef<{ trigger: HTMLButtonElement; top: number } | null>(null)
  const reader = useRef<HTMLElement | null>(null)
  const open = !!current && !!vocabulary.data
  useEffect(() => {
    if (!anchor.current) return
    if (!selected) {
      const { trigger, top } = anchor.current
      anchor.current = null
      trigger.focus({ preventScroll: true })
      window.scrollTo(0, top)
    } else if (open) {
      reader.current?.focus({ preventScroll: true })
      reader.current?.scrollIntoView({ block: 'start' })
    }
  }, [open, selected])
  const unconfirmed = entries.data?.unconfirmed ?? 0
  function resetSelection() {
    setChecked([])
    setReviewIds([])
  }
  const go = (
    nextCategory: string | null,
    material: string | null,
    versionNo?: number,
    holding?: string,
  ) => {
    if (category !== nextCategory) resetSelection()
    router.replace(paths.library(nextCategory, material, versionNo, location?.folder, holding), {
      scroll: false,
    })
  }
  const set = (patch: Partial<Filters>) => {
    resetSelection()
    setConditions({ ...conditions, [mode]: { ...filters, ...patch } })
  }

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

  const shelf = (
    <DisplaySession csrfToken={csrfToken} rows={shown.map(targetOf)} setChecked={setChecked}>
      <FavoritePanel csrfToken={csrfToken} initial={location?.favoriteOperation ?? null} />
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

      {visibility.data?.revision === 0 && (
        <section className="rounded-lg border p-3 text-sm">
          <p>{t('defaultExplain')}</p>
          <Link href={paths.settings} className="text-primary underline">
            {t('defaultTitle')}
          </Link>
        </section>
      )}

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

      <LibraryFolders
        actionsRef={folders}
        mode={mode}
        switchMode={(next) => {
          dragged.current = null
          resetSelection()
          setBrowse(next)
        }}
        csrfToken={csrfToken}
        active={activeFolder}
        targets={targets}
        dragged={dragged}
        onSelect={(value) => {
          resetSelection()
          router.replace(paths.library(category, null, null, value))
        }}
        onResult={(items) => {
          setReviewIds([])
          setChecked(
            items
              .filter((row) => row.status === 'missing_source' || row.status === 'unavailable')
              .map((row) => row.material_id + ':' + row.version_no),
          )
        }}
      />
      <ShelfFilters
        key={mode}
        byType={byType}
        industry={industry}
        filters={filters}
        set={set}
        vocabulary={vocabulary.data}
        years={entries.data?.years}
        counts={entries.data?.basis_counts}
        category={category}
        clearCategory={() => go(null, null)}
      />
      <div className="flex flex-wrap items-center gap-2">
        <select
          className={selectClass}
          aria-label={t('order')}
          value={order}
          onChange={(event) => {
            resetSelection()
            setOrder(event.target.value)
          }}
        >
          {(['recent', 'name', 'period', 'disclosed'] as const).map((v) => (
            <option key={v} value={v}>
              {t('orderLabel.' + v)}
            </option>
          ))}
        </select>

        <div role="group" aria-label={t('view')} className="flex gap-1">
          {(['list', 'cards'] as const).map((mode) => (
            <Button
              key={mode}
              size="sm"
              type="button"
              variant={(mode === 'cards') === cards ? 'secondary' : 'ghost'}
              aria-pressed={(mode === 'cards') === cards}
              onClick={() => choose(mode === 'cards')}
            >
              {t(mode)}
            </Button>
          ))}
        </div>
        <Link
          href={
            activeFolder && activeFolder !== 'unfiled'
              ? paths.upload + '?folder=' + encodeURIComponent(activeFolder)
              : paths.upload
          }
          className="text-primary ml-auto px-2 text-sm underline"
        >
          {t('upload')}
        </Link>
      </div>
      {checked.length ? (
        <section
          ref={batch}
          tabIndex={-1}
          aria-label={t('batch')}
          className="bg-muted flex flex-wrap items-center gap-2 rounded-lg p-2 text-sm"
        >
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

      <div
        className={
          current
            ? 'group/asset grid gap-6 lg:grid-cols-2 lg:has-[[data-reader-open]]:grid-cols-1'
            : ''
        }
      >
        <section
          aria-label={t('title')}
          className="overflow-x-auto group-has-[[data-reader-open]]/asset:hidden"
        >
          <AssetPages pages={entries} onChange={resetSelection} />
          {entries.data && (
            <p role="status" className="text-muted-foreground pb-2 text-xs">
              {entries.data.classification_pending
                ? t('incomplete', {
                    count: entries.data.total,
                    pending: entries.data.classification_pending,
                  })
                : t('total', { count: entries.data.total })}
            </p>
          )}
          {entries.isPending ? <p className="text-sm">{t('loading')}</p> : null}
          <ErrorNote error={entries.error} />
          {entries.data && shown.length === 0 ? (
            <div className="space-y-3 py-6 text-center text-sm">
              {filtered ? (
                <>
                  {!entries.data.classification_pending && <p>{t('noMatch')}</p>}
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      set(EMPTY_FILTERS)
                      if (query || classification) clearSearch()
                      if (category || activeFolder) router.replace(paths.library())
                    }}
                  >
                    {t('clearAll')}
                  </Button>
                </>
              ) : entries.data.overall === 0 && !selected ? (
                <>
                  <p>{t('empty')}</p>
                  <CrossAppLink
                    to="knowmart.knowledge"
                    className="text-primary inline-block py-2 underline"
                    fallback={<p>{t('marketMissing')}</p>}
                  >
                    {t('findKnowledge')}
                  </CrossAppLink>
                </>
              ) : null}
            </div>
          ) : null}
          {shown.length ? (
            <ShelfResults
              shown={shown}
              current={current}
              vocabulary={vocabulary.data}
              dragged={byType ? null : dragged}
              selectedIds={selectedIds}
              setChecked={(ids) => {
                setReviewIds([])
                setChecked(ids)
              }}
              onOpen={(entry, trigger) => {
                anchor.current = { trigger, top: window.scrollY }
                go(category, entry.material.material_id, entry.version.version_no, entry.holding_id)
              }}
              cards={cards}
            />
          ) : null}
        </section>
        {selected && (
          <DescriptionSession
            material={selected}
            key={selected}
            initial={location?.descriptionOperation ?? null}
            accessError={pinned.error ?? vocabulary.error}
            csrfToken={csrfToken}
          >
            {current && vocabulary.data ? (
              <aside
                ref={reader}
                tabIndex={-1}
                className="min-w-0 scroll-mt-44 group-has-[[data-reader-open]]/asset:border-0 group-has-[[data-reader-open]]/asset:pl-0 lg:scroll-mt-24 lg:border-l lg:pl-6"
              >
                <MaterialDetail
                  key={rowKey(current)}
                  entry={current}
                  vocabulary={vocabulary.data}
                  csrfToken={csrfToken}
                  onClose={() => go(category, null)}
                />
              </aside>
            ) : null}
          </DescriptionSession>
        )}
        {ambiguous && selected ? (
          <VersionChoices id={selected} category={category} />
        ) : !location || (selected && pinned.isError) ? (
          <p role="status" className="text-muted-foreground text-sm">
            {t('notFound')}
          </p>
        ) : null}
      </div>
      {checked.length > 0 && !selected && (
        <div
          role="group"
          aria-label={t('selection')}
          className="bg-background sticky bottom-0 z-10 flex flex-wrap items-center gap-1 border-t py-1 pb-[max(.25rem,env(safe-area-inset-bottom))] text-sm"
        >
          <span role="status" className="mr-auto">
            {t('checked', { count: selectedRows.length })}
          </span>
          {!byType && (
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={() => showActions(folders.current)}
            >
              {t('organize')}
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            onClick={() => showActions(batch.current)}
          >
            {t('batch')}
          </Button>
          <Button
            type="button"
            variant="ghost"
            className="min-h-11"
            disabled={deleting}
            onClick={resetSelection}
          >
            {t('deselect')}
          </Button>
        </div>
      )}
    </DisplaySession>
  )
  return (
    <OrganizationDesk
      csrfToken={csrfToken}
      requested={location?.organizationWork}
      initial={location?.organizationOperation ?? null}
      current={
        current?.material.mine &&
        current.material.content_origin === 'upload' &&
        current.holding.basis === 'upload'
          ? {
              material: current.material.material_id,
              name: current.material.name,
              version: current.version.version_no,
              original: current.version.sha256,
              approved: current.ready_readings.includes('text'),
            }
          : null
      }
    >
      {shelf}
    </OrganizationDesk>
  )
}
