'use client'

import { z } from 'zod'
import { CrossAppLink } from '@/components/common/cross-app-link'
import { useSearchParams } from 'next/navigation'
import { ApiClientError } from '@/lib/common/api-client'
import { libraryLocation } from '@/lib/library-location'
import { useFormatter, useTranslations } from 'next-intl'
import { useState } from 'react'
import { Link } from '@/i18n/navigation'
import { OrganizationButton } from './organization'
import { VersionReader } from './version-reader'
import { DisplayChange } from './display-change'
import { ReadReceipts } from './read-receipts'

import type { Entry, Vocabulary } from '@/contracts/library'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

import {
  downloadHref,
  useAddVersion,
  useExperts,
  useHistory,
  useConversion,
  useImpact,
  useLibraryActions,
  useRenditions,
  useMaterialUses,
  useVersions,
  useSources,
} from '../api/library'
import {
  LICENSES,
  canAddVersion,
  canChangeLicense,
  canConvert,
  canHandToMarket,
  descriptionBody,
  reviewDescription,
  draftOf,
  formatBytes,
  isLowering,
  isShownTo,
  needsAttest,
  parseUse,
  paths,
  type Draft,
} from '../model/library'
import { DescriptionForm } from './description-form'
import { FailureReason, ProcessingPanel } from './processing-panel'
import { ErrorNote } from './error-note'

const sectionClass = 'space-y-3 rounded-lg border p-4'

const deliverySource = z.object({
  task: z.uuid(),
  run: z.uuid(),
  revision: z.number().int().positive(),
  version: z.number().int().positive(),
  incomplete: z.boolean(),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
})

function VersionSources({ entry }: { entry: Entry }) {
  const t = useTranslations('library.detail.sources')
  const format = useFormatter()
  const [page, setPage] = useState(0)
  const version = entry.version.version_no
  const result = useSources(entry.material.material_id, version, entry.holding_id, page)
  const title = t('title', { version })
  if (result.isError) return <ErrorNote error={result.error} />
  const data = result.data
  return (
    <section aria-label={title} className="space-y-2 rounded-lg border p-4 text-sm wrap-anywhere">
      <h3 className="font-medium">{title}</h3>
      {data?.corrected && <p>{t('corrected')}</p>}
      {result.isPending && <p role="status">{t('loading')}</p>}
      {data?.sources.length === 0 && <p>{t('missing')}</p>}
      <ul className="divide-y">
        {data?.sources.map((row, i) => (
          <li key={i} className="py-2">
            <strong>{t(row.decision)}</strong>
            <p>
              {[
                row.issuer,
                row.publication,
                row.revision && t('revision', { revision: row.revision }),
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
            <p className="text-muted-foreground">
              {[
                row.channel,
                format.dateTime(new Date(row.received), {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                }),
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </li>
        ))}
      </ul>
      {page > 0 && (
        <Button type="button" variant="outline" onClick={() => setPage(page - 1)}>
          {t('previous')}
        </Button>
      )}
      {data?.more && (
        <Button type="button" variant="outline" onClick={() => setPage(page + 1)}>
          {t('next')}
        </Button>
      )}
    </section>
  )
}

function DeliverySource({ entry }: { entry: Entry }) {
  const t = useTranslations('library.detail')
  const { mine, content_origin, provenance } = entry.material
  if (
    !mine ||
    content_origin !== 'output' ||
    provenance?.caller !== 'knowbench' ||
    !provenance.workspace
  )
    return null
  const found = deliverySource.safeParse(provenance.workspace)
  if (!found.success) return <p>{t('missingSource')}</p>
  const ref = found.data
  return (
    <section className="space-y-1 text-sm break-all">
      <h3 className="font-medium">
        {t('workspaceSource', { revision: ref.revision, version: ref.version })}
      </h3>
      {ref.incomplete && <p>{t('partialDelivery')}</p>}
      <details>
        <summary>{t('deliveryEvidence')}</summary>
        <p>{t('originalTask', { task: ref.task, run: ref.run })}</p>
        <p>SHA-256 · {ref.sha256}</p>
      </details>
      <CrossAppLink
        to="knowbench.delivery"
        refValue={ref.task}
        className="underline"
        fallback={<span>{t('noWorkbench')}</span>}
      >
        {t('openDelivery')}
      </CrossAppLink>
    </section>
  )
}

// 一份资料的详情（0044 第 2.2 节）：描述、内容版本与读法、展示按钮、许可档、谁读过、删。
export function MaterialDetail({
  entry,
  vocabulary,
  csrfToken,
  onClose,
}: {
  entry: Entry
  vocabulary: Vocabulary
  csrfToken: string
  onClose: () => void
}) {
  const t = useTranslations('library.detail')
  const tc = useTranslations('library.shelf.basisNames')
  const holding = libraryLocation(useSearchParams())?.holding ?? null
  const id = entry.material.material_id
  const actions = useLibraryActions(csrfToken)
  return (
    <article className="space-y-4" aria-label={entry.material.name}>
      <header className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold break-all">{entry.material.name}</h2>
          <p className="text-muted-foreground text-xs">
            v{entry.version.version_no} ·{' '}
            {tc.has(entry.holding.basis) ? tc(entry.holding.basis) : entry.holding.basis}
            {' · '}
            {t('versions', { count: entry.visible_version_count })}
          </p>
        </div>
        <Button type="button" variant="ghost" size="sm" onClick={onClose}>
          {t('close')}
        </Button>
      </header>
      <VersionReader key={holding} entry={entry} holding={holding} csrfToken={csrfToken}>
        <OrganizationButton />
        <DeliverySource entry={entry} />
        {['disclosure', 'collected'].includes(entry.material.content_origin) && (
          <VersionSources
            key={[id, entry.version.version_no, entry.holding_id].join('/')}
            entry={entry}
          />
        )}
        {/* 换了一份、或后端回来的描述变了，表单从新的起（key 变了就重来） */}
        <DescriptionSection
          key={`${id}:${JSON.stringify(entry.material.description)}`}
          entry={entry}
          vocabulary={vocabulary}
          actions={actions}
        />
        <VersionsSection key={entry.material.material_id} entry={entry} csrfToken={csrfToken} />
        <DisplaySection entry={entry} actions={actions} />
        <LicenseSection key={`${id}:${entry.material.license}`} entry={entry} actions={actions} />
        {canConvert(entry) ? <ConvertSection entry={entry} actions={actions} /> : null}
        <ReadReceipts owner={entry.material.mine} id={id} />
        {entry.material.mine ? <HistorySection id={id} /> : null}
        {entry.material.mine ? (
          <DeleteSection entry={entry} actions={actions} onDeleted={onClose} />
        ) : null}
      </VersionReader>
    </article>
  )
}

type Actions = ReturnType<typeof useLibraryActions>

function DescriptionSection({
  entry,
  vocabulary,
  actions,
}: {
  entry: Entry
  vocabulary: Vocabulary
  actions: Actions
}) {
  const t = useTranslations('library.detail')
  const ts = useTranslations('library.status')
  const d = entry.material.description
  const [draft, setDraft] = useState<Draft>(() => draftOf(d))
  const editable = entry.material.mine
  const review = reviewDescription(draft, vocabulary)
  const save = (confirm: boolean) => {
    if (
      review.blocked ||
      (confirm && review.missing.length > 0) ||
      actions.describe.isPending ||
      !editable
    )
      return
    actions.describe.mutate({
      id: entry.material.material_id,
      body: descriptionBody(draft, confirm),
    })
  }
  // 没确认的栏都当待确认：识别出来的、迁移来的，本人点确认后才参与解析
  const pending = new Set(
    d.status === 'unconfirmed'
      ? [
          'doc_type',
          'subject',
          'period',
          'disclosed_on',
          'edition',
          'topics',
          'industry',
          'language',
          ...Object.keys(d.attributes).map((k) => `attributes.${k}`),
        ]
      : [],
  )
  return (
    <section className={sectionClass}>
      <div className="flex items-center justify-between">
        <h3 className="font-medium">{t('description')}</h3>
        <span className="text-xs">
          {ts.has(d.status) ? ts(d.status) : d.status}
          {!d.resolvable && d.status !== 'unconfirmed' ? ` · ${t('oldVocabulary')}` : null}
        </span>
      </div>
      {d.status === 'unconfirmed' ? (
        <p className="text-muted-foreground text-xs">{t('unconfirmedHint')}</p>
      ) : null}
      <DescriptionForm
        review={review}
        draft={draft}
        onChange={setDraft}
        vocabulary={vocabulary}
        recognized={pending}
        disabled={!editable || actions.describe.isPending}
      />
      {editable ? (
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            disabled={review.blocked || review.missing.length > 0 || actions.describe.isPending}
            onClick={() => save(true)}
          >
            {t('saveConfirm')}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={review.blocked || actions.describe.isPending}
            onClick={() => save(false)}
          >
            {t('saveOnly')}
          </Button>
        </div>
      ) : (
        <p className="text-muted-foreground text-xs">{t('notOwner')}</p>
      )}
      <ErrorNote error={actions.describe.error} />
    </section>
  )
}

function VersionsSection({ entry, csrfToken }: { entry: Entry; csrfToken: string }) {
  const t = useTranslations('library.detail')
  const format = useFormatter()
  const id = entry.material.material_id
  const location = libraryLocation(useSearchParams())
  const versions = useVersions(id)
  const displays = useMaterialUses(id)
  const addVersion = useAddVersion(csrfToken)
  const [open, setOpen] = useState<number | null>(null)
  const [selection, select] = useState<{ file: File; expected: number } | null>(null)
  const latest = Math.max(
    entry.material.current_version,
    ...(versions.data ?? []).map((v) => v.version_no),
  )
  const changed = selection && (selection.expected !== latest || addVersion.conflict)
  const [process, setProcess] = useState(false)
  const processable = entry.material.mine && entry.material.content_origin === 'upload'
  const showProcessing =
    processable || (entry.material.mine && entry.material.content_origin === 'collected')
  return (
    <section className={sectionClass}>
      <h3 className="font-medium">{t('contentVersions')}</h3>
      <ErrorNote error={displays.error} />
      <p className="text-muted-foreground text-xs">{t('versionsHint')}</p>
      <ul className="divide-y text-sm">
        {(versions.data ?? []).map((v) => (
          <li key={v.version_no} className="space-y-1 py-2">
            <div className="flex flex-wrap items-center gap-3">
              <Link
                className="font-medium underline"
                href={paths.library(
                  location?.category,
                  id,
                  v.version_no,
                  location?.folder,
                  location?.version === v.version_no ? location.holding : null,
                )}
                aria-current={v.version_no === entry.version.version_no ? 'page' : undefined}
              >
                v{v.version_no}
              </Link>
              <span>
                {format.dateTime(new Date(v.created_at), {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                })}
              </span>
              <span>{formatBytes(v.size_bytes)}</span>
              <span className="font-mono text-xs">{v.sha256.slice(0, 8)}</span>
              <a
                className="text-primary underline"
                href={downloadHref(
                  id,
                  v.version_no,
                  location?.version === v.version_no ? location.holding : null,
                )}
                download
              >
                {t('download')}
              </a>
              <button
                type="button"
                className="text-primary underline"
                onClick={() => setOpen(open === v.version_no ? null : v.version_no)}
              >
                {open === v.version_no ? t('hideReadings') : t('showReadings')}
              </button>
            </div>
            <Link
              className="inline-flex min-h-10 items-center text-sm underline"
              href={`/consents?material_id=${encodeURIComponent(id)}&version_no=${v.version_no}`}
            >
              {t('authorizations')}
            </Link>
            {displays.isSuccess && (
              <DisplayChange
                rows={[{ material_id: id, version_no: v.version_no, name: entry.material.name }]}
                csrfToken={csrfToken}
                visibleTo={displays.data
                  .filter((u) => u.version_no === v.version_no && u.use.startsWith('app:'))
                  .map((u) => u.use.slice(4))}
              />
            )}
            {open === v.version_no && showProcessing && (
              <ProcessingPanel id={id} version={v.version_no} csrfToken={csrfToken} />
            )}
            {open === v.version_no ? (
              <Readings
                id={id}
                versionNo={v.version_no}
                receiptsOnly={showProcessing}
                holding={location?.version === v.version_no ? location.holding : null}
              />
            ) : null}
          </li>
        ))}
      </ul>
      <ErrorNote error={versions.error} />
      {canAddVersion(entry) ? (
        <div className="space-y-2 border-t pt-3 text-sm">
          <label className="block space-y-2">
            <span className="font-medium">{t('newVersion')}</span>
            <input
              className="block w-full min-w-0"
              type="file"
              disabled={addVersion.isPending || addVersion.uncertain}
              onChange={(event) => {
                const file = event.target.files?.[0]
                event.target.value = ''
                addVersion.reset()
                select(file ? { file, expected: entry.version.version_no } : null)
              }}
            />
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={process}
              onChange={(event) => setProcess(event.target.checked)}
            />
            {t('processNew')}
          </label>
          <Button
            type="button"
            size="sm"
            disabled={!selection || !!changed || addVersion.isPending || addVersion.uncertain}
            onClick={() =>
              selection &&
              addVersion.mutate(
                { id, ...selection, process },
                {
                  onSuccess: () => {
                    select(null)
                    setProcess(false)
                  },
                },
              )
            }
          >
            {t('uploadVersion')}
          </Button>
          {selection && (
            <p className="break-all">
              {selection.file.name} · v{selection.expected} → v{selection.expected + 1}
            </p>
          )}
          {selection && changed && (
            <div className="space-y-2">
              <p role="alert">{t('reviewBase', { previous: selection.expected, latest })}</p>
              {latest > selection.expected ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    select({ ...selection, expected: latest })
                    addVersion.reset()
                  }}
                >
                  {t('adoptBase', { latest })}
                </Button>
              ) : (
                <Button type="button" variant="outline" onClick={() => void versions.refetch()}>
                  {t('checkVersions')}
                </Button>
              )}
            </div>
          )}
          {addVersion.uncertain ? (
            <p role="alert">{t('unverified')}</p>
          ) : (
            !changed && <ErrorNote error={addVersion.error} />
          )}
          {addVersion.data && (
            <p role="status">
              {t('addedVersion', { version: addVersion.data.version.version_no })}
            </p>
          )}
        </div>
      ) : null}
    </section>
  )
}

// 一版的读法齐不齐：正文、按页文字、表格、检索索引，哪种就绪、哪种没成及原因
function Readings({
  id,
  versionNo,
  holding,
  receiptsOnly,
}: {
  receiptsOnly: boolean
  id: string
  versionNo: number
  holding: string | null
}) {
  const t = useTranslations('library.readings')
  const renditions = useRenditions(id, versionNo, holding)
  if (renditions.isPending) return <p className="text-muted-foreground text-xs">{t('loading')}</p>
  if (renditions.isError) return <ErrorNote error={renditions.error} />
  const found = renditions.data ?? []
  if (receiptsOnly && !found.length) return null
  const body = found.find((row) => row.kind === 'text' && row.current)
  return (
    <div>
      {receiptsOnly && <h4 className="text-sm font-medium">{t('receipts')}</h4>}
      <ul className="ml-4 space-y-1 text-xs">
        {(['text', 'pages', 'table'] as const).map((kind) => {
          const latest =
            found.find((r) => r.kind === kind && r.current) ??
            found.filter((r) => r.kind === kind).at(-1)
          if (receiptsOnly && !latest) return null
          const reason =
            latest && typeof latest.detail.reason === 'string' ? latest.detail.reason : null
          return (
            <li key={kind}>
              <span className="font-medium">{t(kind)}</span>
              {': '}
              {latest ? t(`status.${latest.status}`) : t('none')}
              {reason ? (
                <>
                  {' '}
                  · <FailureReason reason={reason} />
                </>
              ) : null}
            </li>
          )
        })}
        {body &&
          (['web', 'evidence'] as const).map((purpose) => (
            <li key={purpose}>
              {t(purpose, { edition: body.rendition_no })} · {t(`status.${body.indexes[purpose]}`)}
            </li>
          ))}
      </ul>
      {!receiptsOnly && body && (
        <Button
          type="button"
          variant="outline"
          disabled={renditions.isFetching}
          onClick={() => void renditions.refetch()}
        >
          {t('processing.refresh')}
        </Button>
      )}
    </div>
  )
}

function DisplaySection({ entry, actions }: { entry: Entry; actions: Actions }) {
  const t = useTranslations('library.display')
  const id = entry.material.material_id
  const experts = useExperts(true)
  const toggle = (use: string) =>
    isShownTo(entry, use) ? actions.hide.mutate({ id, use }) : actions.show.mutate({ id, use })
  const frozen = entry.shown.map(parseUse).filter((u) => u.kind === 'expert' && u.version)
  return (
    <section className={sectionClass}>
      <h3 className="font-medium">{t('title')}</h3>
      {canHandToMarket(entry) ? (
        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            checked={isShownTo(entry, 'market')}
            onChange={() => toggle('market')}
          />
          <span>
            {t('toMarket')}
            <span className="text-muted-foreground block text-xs">{t('marketHint')}</span>
          </span>
        </label>
      ) : null}
      <div className="space-y-1 text-sm">
        <span className="font-medium">
          {entry.category === 'purchased' ? t('bindOwnExpert') : t('bindExpert')}
        </span>
        <p className="text-muted-foreground text-xs">{t('bindHint')}</p>
        <ErrorNote error={experts.error} />
        {experts.data && experts.data.length === 0 ? (
          <p className="text-muted-foreground text-xs">{t('noExperts')}</p>
        ) : null}
        {(experts.data ?? []).map((expert) => (
          <label key={expert.expert_id} className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={isShownTo(entry, `expert:${expert.expert_id}`)}
              onChange={() => toggle(`expert:${expert.expert_id}`)}
            />
            {expert.name}
            {expert.latest_version ? (
              <span className="text-muted-foreground text-xs">v{expert.latest_version}</span>
            ) : null}
          </label>
        ))}
        {frozen.length ? (
          <p className="text-muted-foreground text-xs">
            {t('frozen', {
              list: frozen
                .map((u) => (u.kind === 'expert' ? `${u.expert}@${u.version}` : ''))
                .join('、'),
            })}
          </p>
        ) : null}
      </div>
      <ErrorNote error={actions.show.error ?? actions.hide.error} />
    </section>
  )
}

function LicenseSection({ entry, actions }: { entry: Entry; actions: Actions }) {
  const t = useTranslations('library.license')
  const id = entry.material.material_id
  const current = entry.material.license
  const [target, setTarget] = useState(current)
  const [attest, setAttest] = useState(false)
  const lowering = isLowering(current, target)
  const impact = useImpact(id, lowering)
  const raising = needsAttest(current, target)
  return (
    <section className={sectionClass}>
      <h3 className="font-medium">{t('title')}</h3>
      <p className="text-sm">{t('current', { license: t(current) })}</p>
      {canChangeLicense(entry) ? (
        <div className="space-y-2 text-sm">
          <select
            className="h-8 max-w-full rounded-lg border px-2"
            value={target}
            onChange={(event) => {
              setTarget(event.target.value)
              setAttest(false)
            }}
          >
            {LICENSES.map((code) => (
              <option key={code} value={code}>
                {t(code)}
              </option>
            ))}
          </select>
          {raising ? (
            <label className="flex items-start gap-2 rounded-md bg-amber-50 p-2">
              <input
                type="checkbox"
                checked={attest}
                onChange={(event) => setAttest(event.target.checked)}
              />
              <span>{t('attest', { license: t(target) })}</span>
            </label>
          ) : null}
          {lowering && impact.data ? <ImpactList impact={impact.data} lowering /> : null}
          <Button
            type="button"
            size="sm"
            disabled={
              target === current ||
              (raising && !attest) ||
              (lowering && (!impact.isSuccess || impact.isFetching)) ||
              actions.setLicense.isPending
            }
            onClick={() => actions.setLicense.mutate({ id, license: target, attest })}
          >
            {t('change')}
          </Button>
          <p className="text-muted-foreground text-xs">{t('logged')}</p>
        </div>
      ) : (
        <p className="text-muted-foreground text-xs">{t('fixed')}</p>
      )}
      <ErrorNote error={actions.setLicense.error ?? (lowering && impact.error)} />
    </section>
  )
}

export function ImpactList({
  impact,
  lowering = false,
}: {
  impact: NonNullable<ReturnType<typeof useImpact>['data']>
  lowering?: boolean
}) {
  const t = useTranslations('library.impact')
  const lines = [
    impact.market ? t(lowering ? 'marketLowering' : 'market') : null,
    impact.bound_experts.length ? t('bound', { list: impact.bound_experts.join('、') }) : null,
    impact.frozen_experts.length ? t('frozen', { list: impact.frozen_experts.join('、') }) : null,
    impact.other_holders ? t('holders', { count: impact.other_holders }) : null,
    impact.active_grants ? t('grants', { count: impact.active_grants }) : null,
  ].filter(Boolean)
  return (
    <div className="rounded-md bg-amber-50 p-2 text-xs">
      <p className="font-medium">{lines.length ? t('title') : t('none')}</p>
      <ul className="list-disc pl-4">
        {lines.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </div>
  )
}

function ConvertSection({ entry, actions }: { entry: Entry; actions: Actions }) {
  const t = useTranslations('library.convert')
  const tl = useTranslations('library.license')
  const [name, setName] = useState(entry.material.name)
  const [license, setLicense] = useState('self')
  const [attest, setAttest] = useState(false)
  const id = entry.material.material_id
  const [operation, setOperation] = useState<string | null>(null)
  const status = useConversion(id, entry.version.version_no, operation)
  const result = status.data
  const raising = needsAttest('self', license)
  const submitted = actions.convert.variables?.id === id
  const pending = submitted && actions.convert.isPending
  if (result?.saved && !status.isError)
    return (
      <section className={sectionClass}>
        <p role="status">{result.available.length ? t('done') : t('lost')}</p>
        {result.available.map((target, index) => (
          <Link
            key={target}
            className="text-primary block underline"
            href={paths.library('uploaded', target, 1)}
          >
            {t('open', { index: index + 1 })}
          </Link>
        ))}
      </section>
    )
  if (!result || status.isError || operation)
    return (
      <section className={sectionClass}>
        <p role="status">{operation ? t('unconfirmed') : t('checking')}</p>
        <ErrorNote error={status.error} />
        <Button type="button" disabled={status.isFetching} onClick={() => void status.refetch()}>
          {t('lookup')}
        </Button>
      </section>
    )
  const valid = !needsAttest(result.maximum, license)
  return (
    <section className={sectionClass}>
      <h3 className="font-medium">{t('title')}</h3>
      <p className="text-muted-foreground text-xs">{t('hint')}</p>
      <p className="text-sm break-all">
        {t('scope', {
          version: entry.version.version_no,
          limit: tl(result.maximum),
          task: String(entry.material.provenance?.task_ref ?? '—'),
        })}
      </p>
      <Input value={name} maxLength={200} onChange={(event) => setName(event.target.value)} />
      <select
        className="h-8 rounded-lg border px-2 text-sm"
        value={license}
        onChange={(event) => {
          setLicense(event.target.value)
          setAttest(false)
        }}
      >
        {LICENSES.filter((code) => !needsAttest(result.maximum, code)).map((code) => (
          <option key={code} value={code}>
            {tl(code)}
          </option>
        ))}
      </select>
      {raising ? (
        <label className="flex items-start gap-2 rounded-md bg-amber-50 p-2 text-sm">
          <input type="checkbox" checked={attest} onChange={(e) => setAttest(e.target.checked)} />
          <span>{tl('attest', { license: tl(license) })}</span>
        </label>
      ) : null}
      <Button
        type="button"
        size="sm"
        disabled={!valid || !name.trim() || (raising && !attest) || pending}
        onClick={() => {
          const decision = crypto.randomUUID()
          actions.convert.mutate(
            { id, operation: decision, name, license, attest },
            {
              onSuccess: () => setOperation(decision),
              onError: (error) => {
                if (
                  !(error instanceof ApiClientError && [400, 403, 413, 422].includes(error.status))
                )
                  setOperation(decision)
              },
            },
          )
        }}
      >
        {t('submit')}
      </Button>
      <ErrorNote error={submitted && actions.convert.error} />
    </section>
  )
}

function HistorySection({ id }: { id: string }) {
  const t = useTranslations('library.history')
  const tl = useTranslations('library.license')
  const format = useFormatter()
  const [open, setOpen] = useState(false)
  const history = useHistory(id, open)
  const licenseName = (value: unknown) =>
    typeof value === 'string' && tl.has(value) ? tl(value) : t('none')
  return (
    <section className={sectionClass}>
      <button type="button" className="font-medium" onClick={() => setOpen(!open)}>
        {t('title')} {open ? '▾' : '▸'}
      </button>
      {open && <ErrorNote error={history.error} />}
      {open ? (
        <ul className="space-y-1 text-xs">
          {(history.data ?? []).map((h, index) => (
            <li key={`${h.at}-${index}`}>
              {format.dateTime(new Date(h.at), { dateStyle: 'medium', timeStyle: 'short' })}
              {' · '}
              {h.what === 'license'
                ? t('license', {
                    from: licenseName(h.before.license),
                    to: licenseName(h.after.license),
                    attested: h.after.attested ? t('attested') : t('notAttested'),
                  })
                : h.what === 'recognized'
                  ? t('recognized', { version: String(h.after.rules_version ?? '?') })
                  : t('description')}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  )
}

function DeleteSection({
  entry,
  actions,
  onDeleted,
}: {
  entry: Entry
  actions: Actions
  onDeleted: () => void
}) {
  const t = useTranslations('library.delete')
  const [asking, setAsking] = useState(false)
  const impact = useImpact(entry.material.material_id, asking)
  return (
    <section className={sectionClass}>
      {!asking ? (
        <Button type="button" variant="destructive" size="sm" onClick={() => setAsking(true)}>
          {t('start')}
        </Button>
      ) : (
        <div className="space-y-2 text-sm">
          <p>{t('explain')}</p>
          {impact.data ? <ImpactList impact={impact.data} /> : null}
          <div className="flex gap-2">
            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={!impact.data || actions.remove.isPending}
              onClick={() =>
                actions.remove.mutate({ id: entry.material.material_id }, { onSuccess: onDeleted })
              }
            >
              {t('confirm')}
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={() => setAsking(false)}>
              {t('cancel')}
            </Button>
          </div>
        </div>
      )}
      <ErrorNote error={actions.remove.error ?? impact.error} />
    </section>
  )
}
