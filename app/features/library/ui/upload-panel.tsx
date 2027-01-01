'use client'

import { useSearchParams } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Link, useRouter } from '@/i18n/navigation'
import { ApiClientError } from '@/lib/common/api-client'
import type { UploadSource } from '@/contracts/cross-app'
import { useUploadSource } from '@/lib/cross-app/use-cross-app'
import { leaveTo } from '@/lib/leave-to'
import { useFolders, useUsage, useVocabulary } from '../api/library'
import type { Receipt, UploadRequest } from '@/contracts/transfers'
import { formatBytes, folderNames, paths, type Draft } from '../model/library'
import { useUploadBatch } from '../api/use-upload-batch'
import { eligible, group, type Row } from '../model/upload'
import { ErrorNote } from './error-note'
import { UploadReview } from './upload-review'

export function UploadPanel({ csrfToken }: { csrfToken: string }) {
  const t = useTranslations('library.upload')
  const { ref, query } = useUploadSource()
  if (ref === null) return <BatchPanel csrfToken={csrfToken} />
  if (ref && query.isPending) return <p role="status">{t('directChecking')}</p>
  const invalid =
    !ref ||
    (query.error instanceof ApiClientError && [401, 403, 404, 422].includes(query.error.status))
  async function verify() {
    const latest = await query.refetch()
    if (!latest.isError) return latest.data
  }
  return (
    <>
      {(invalid || query.isError) && (
        <div role="alert" className="flex flex-wrap items-center gap-3">
          <p>{invalid ? t('directExpired') : t('directUnavailable')}</p>
          {!invalid && (
            <Button disabled={query.isFetching} onClick={() => void verify()}>
              {t('directRetry')}
            </Button>
          )}
          <Link className="underline" href={paths.library()}>
            {t('directHome')}
          </Link>
        </div>
      )}
      {!invalid && query.data && (
        <BatchPanel
          key={ref}
          csrfToken={csrfToken}
          link={{ source: query.data, verify, checking: query.isFetching || query.isError }}
        />
      )}
    </>
  )
}

const NO_PREFILL: Partial<Draft> = {}

function BatchPanel({
  csrfToken,
  link,
}: {
  csrfToken: string
  link?: {
    source: UploadSource
    verify: () => Promise<UploadSource | undefined>
    checking: boolean
  }
}) {
  const t = useTranslations('library.upload')
  const router = useRouter()
  const search = useSearchParams()
  const prefill = link?.source.prefill ?? NO_PREFILL
  const vocabulary = useVocabulary()
  const usage = useUsage()
  const { tree } = useFolders(csrfToken, null)
  const folders = new Map((tree.data?.items ?? []).map((f) => [f.id, f]))
  const [folder, setFolder] = useState(search.get('folder') ?? '')
  const trail = folderNames(folders, folder)
  const max = usage.data?.max_item_bytes ?? 50 * 1024 * 1024
  const ops = useUploadBatch(csrfToken, search.get('batch'), prefill, max)
  const { rows, active } = ops
  const busy = ops.busy || !!link?.checking
  const [filter, setFilter] = useState('all')
  const [preview, setPreview] = useState(false)
  const [limit, setLimit] = useState(false)
  const restricted = !!folder && !trail.length
  const chosen = rows.filter((r) => r.selected && group(r) === 'ready')
  const ready = chosen.filter(
    (r) => eligible(r, vocabulary.data) && !r.comparison?.candidates.length,
  )
  const bulk = active?.comparison && !active.choice && chosen.length > 0
  function pick(files: FileList | null, resume?: Row) {
    if (!files?.length || busy) return
    setLimit(files.length > 100)
    if (files.length > 100) return
    setFilter('all')
    setPreview(false)
    void ops.upload(Array.from(files), resume)
  }
  async function back() {
    const current = await link?.verify()
    if (current?.return_url) leaveTo(current.return_url)
  }
  function done(receipt: Receipt) {
    if (link?.source.return_url) {
      void back()
      return
    }
    router.push(
      paths.library(
        receipt.action === 'reference' ? null : 'uploaded',
        receipt.material_id,
        receipt.version_no,
        receipt.folder,
      ),
    )
  }
  function submit(list: Row[]) {
    if (!list.length || busy || restricted) return
    const verify = link && (async () => !!(await link.verify()))
    void ops.submit(list, folder || null, trail, done, verify)
  }
  const options = new Map((ops.recent.data ?? []).map((r) => [r.batch, r.pending]))
  if (ops.batch && !options.has(ops.batch)) options.set(ops.batch, 0)
  const groups = ['all', 'transferring', 'ready', 'saved', 'failed', 'expired', 'removed'] as const
  const shown = rows.filter((r) => filter === 'all' || group(r) === filter)
  return (
    <div className="min-w-0 space-y-4 text-sm">
      {link && (
        <section className="rounded-lg border p-4">
          {link.source.return_url ? (
            <Button variant="outline" disabled={busy} onClick={() => void back()}>
              {t('directBack')}
            </Button>
          ) : (
            <p>{t('directNoReturn')}</p>
          )}
          <h2>{t('directTitle', { app: link.source.app })}</h2>
          <p className="[overflow-wrap:anywhere] break-words">
            {[
              prefill.subject,
              prefill.doc_type
                ? (vocabulary.data?.doc_types[prefill.doc_type]?.name ?? prefill.doc_type)
                : null,
              [prefill.period_start, prefill.period_end].filter(Boolean).join(' – '),
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
          <p>{t('directHint')}</p>
        </section>
      )}
      <fieldset
        disabled={busy || usage.isPending}
        className="min-w-0 space-y-3 rounded-lg border p-4"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault()
          pick(e.dataTransfer.files)
        }}
      >
        <label className="block">
          {t('pick')}
          <input
            type="file"
            multiple
            className="mt-1 block w-full"
            accept={usage.data?.accepted.join(',')}
            onChange={(e) => {
              pick(e.target.files)
              e.target.value = ''
            }}
          />
        </label>
        <label className="block">
          {t('folderPick')}
          <input
            type="file"
            multiple
            {...{ webkitdirectory: '' }}
            className="mt-1 block w-full"
            onChange={(e) => {
              pick(e.target.files)
              e.target.value = ''
            }}
          />
        </label>
        <p>
          {t('limits', { size: formatBytes(max) })} {t('drop')}
        </p>
        {usage.data && (
          <p>
            {t('space', {
              used: formatBytes(usage.data.bytes_used),
              quota: formatBytes(usage.data.quota_bytes),
            })}
          </p>
        )}
        {limit && <p role="alert">{t('limit')}</p>}
        {options.size > 0 && (
          <label className="block">
            {t('recent')}
            <select
              className="block w-full border p-2"
              value={ops.batch}
              onChange={(e) => {
                setFilter('all')
                setPreview(false)
                void ops.open(e.target.value)
              }}
            >
              <option value="" disabled>
                {t('chooseBatch')}
              </option>
              {[...options].map(([key, pending]) => (
                <option key={key} value={key}>
                  {key.slice(0, 8)} {pending > 0 && t('pendingCount', { count: pending })}
                </option>
              ))}
            </select>
          </label>
        )}
        {ops.batch && (
          <Button
            variant="outline"
            type="button"
            onClick={() => {
              setPreview(false)
              setFilter('all')
              void ops.open(ops.batch)
            }}
          >
            {t('recover')}
          </Button>
        )}
        <label className="block">
          {t('destination')}
          <select
            className="block w-full border p-2"
            value={folder}
            onChange={(e) => setFolder(e.target.value)}
          >
            <option value="">{t('unfiled')}</option>
            {restricted && (
              <option disabled value={folder}>
                {t('checkFolder')}
              </option>
            )}
            {Array.from(folders.keys()).map((id) => (
              <option key={id} value={id}>
                {folderNames(folders, id).join(' / ')}
              </option>
            ))}
          </select>
        </label>
      </fieldset>
      <ErrorNote
        error={ops.fault ?? ops.recent.error ?? usage.error ?? tree.error ?? vocabulary.error}
      />
      {ops.different && <p role="alert">{t('different')}</p>}
      {busy && <p role="status">{t('working')}</p>}
      {rows.length > 0 && (
        <>
          <div className="flex flex-wrap gap-2">
            {groups.map((key) => {
              const count =
                key === 'all' ? rows.length : rows.filter((r) => group(r) === key).length
              return count > 0 || key === filter ? (
                <Button
                  key={key}
                  size="sm"
                  variant={key === filter ? 'default' : 'outline'}
                  onClick={() => {
                    setFilter(key)
                    setPreview(false)
                    const first = rows.find((r) => key === 'all' || group(r) === key)
                    if (first) ops.focus(first.item)
                  }}
                >
                  {t(key)} {count}
                </Button>
              ) : null
            })}
          </div>
          <ul className="space-y-2">
            {shown.map((r) => {
              const received = r.transfer,
                receipt = received?.receipt
              const pending = r.uncertain || received?.state === 'unconfirmed'
              const desc = r.draft
              return (
                <li
                  key={r.item}
                  className="space-y-2 rounded-lg border p-3 break-all"
                  aria-current={r === active}
                >
                  <div className="flex flex-wrap items-center gap-3">
                    {rows.length > 1 && group(r) === 'ready' && r.comparison && (
                      <input
                        aria-label={t('select', { name: r.path })}
                        type="checkbox"
                        checked={r.selected}
                        disabled={busy}
                        onChange={(e) => {
                          ops.patch(r.item, { selected: e.target.checked })
                          setPreview(false)
                        }}
                      />
                    )}
                    <button
                      className="min-h-10 text-left underline"
                      onClick={() => {
                        ops.focus(r.item)
                        setPreview(false)
                      }}
                    >
                      {r.path}
                    </button>
                    <span>{t(group(r))}</span>
                  </div>
                  {r.comparison && (
                    <p>
                      {[
                        desc.doc_type ? vocabulary.data?.doc_types[desc.doc_type]?.name : null,
                        desc.subject,
                        desc.period_start,
                        desc.period_end,
                        ...desc.specialties.map(
                          (code) =>
                            vocabulary.data?.specialties.find((item) => item.code === code)?.label,
                        ),
                        t(r.comparison.candidates.length ? 'compare' : 'separate'),
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  )}
                  {received && !receipt && (
                    <p>
                      {formatBytes(received.received)} / {formatBytes(received.size)} ·{' '}
                      {t('expires', { date: new Date(received.expires_at).toLocaleString() })}
                    </p>
                  )}
                  {receipt && (
                    <Link
                      className="text-primary underline"
                      href={paths.library(
                        receipt.action === 'reference' ? null : 'uploaded',
                        receipt.material_id,
                        receipt.version_no,
                        receipt.folder,
                      )}
                    >
                      {t('view', { version: receipt.version_no })} ·{' '}
                      {t(receipt.process ? 'processing' : 'original')}
                    </Link>
                  )}
                  {received?.returns.map((request) => (
                    <SourceSupplement
                      key={request.operation}
                      request={request}
                      busy={busy}
                      check={() => void ops.check(r)}
                      send={(id, reason, refused) =>
                        void ops.answer(r, request.operation, id, reason, refused)
                      }
                    />
                  ))}
                  {received?.state === 'invalid' && <p role="alert">{t('invalidPart')}</p>}
                  {pending ? (
                    <p role="alert">{t('unverified')}</p>
                  ) : (
                    <ErrorNote error={r.problem} />
                  )}
                  {r.tooLarge && <p role="alert">{t('tooLarge', { size: formatBytes(max) })}</p>}
                  {(r.problem || pending) && !r.tooLarge && (
                    <Button disabled={busy} variant="outline" onClick={() => void ops.check(r)}>
                      {t('check')}
                    </Button>
                  )}
                  {received?.state === 'transferring' && !pending && (
                    <label className="block">
                      {t('resume')}
                      <input
                        disabled={busy}
                        type="file"
                        className="block w-full"
                        onChange={(e) => {
                          pick(e.target.files, r)
                          e.target.value = ''
                        }}
                      />
                    </label>
                  )}
                  {(!received ||
                    received.state === 'ready' ||
                    received.state === 'invalid' ||
                    received.state === 'transferring') &&
                    !pending && (
                      <Button disabled={busy} variant="outline" onClick={() => void ops.remove(r)}>
                        {t('remove')}
                      </Button>
                    )}
                </li>
              )
            })}
          </ul>
          {rows.length > 1 && (
            <div className="space-y-2">
              <p>{t('selected', { count: chosen.length })}</p>
              {bulk && (
                <Button disabled={busy} variant="outline" onClick={() => setPreview(true)}>
                  {t('copy')}
                </Button>
              )}
              {preview && bulk && (
                <section className="rounded border p-3 break-all">
                  <p>{t('affected', { name: active.path })}</p>
                  {chosen.map((r) => (
                    <p key={r.item}>{r.path}</p>
                  ))}
                  <Button
                    disabled={busy}
                    onClick={() => {
                      for (const r of chosen)
                        ops.patch(r.item, { draft: active.draft, confirm: false })
                      setPreview(false)
                    }}
                  >
                    {t('apply')}
                  </Button>
                </section>
              )}
              <Button
                disabled={!ready.length || restricted || busy || preview}
                onClick={() => submit(ready)}
              >
                {t('bulk', { count: ready.length })}
              </Button>
            </div>
          )}
          {active &&
            shown.includes(active) &&
            active.transfer?.state === 'ready' &&
            active.comparison &&
            !active.uncertain &&
            vocabulary.data && (
              <UploadReview
                key={active.item}
                row={active}
                prefill={prefill}
                vocabulary={vocabulary.data}
                busy={busy || restricted || preview}
                update={(patch) => ops.patch(active.item, patch)}
                onPage={(n) => void ops.page(active, n)}
                onSave={() => submit([active])}
                direct={!!link?.source.return_url && rows.length === 1}
              />
            )}
        </>
      )}
    </div>
  )
}

function SourceSupplement({
  request,
  busy,
  check,
  send,
}: {
  request: UploadRequest
  busy: boolean
  check: () => void
  send: (id: string, answer: string, refused: () => void) => void
}) {
  const t = useTranslations('library.upload'),
    labels = useTranslations('library.readings')
  const key = 'upload-supplement/' + request.operation
  const [pending, setPending] = useState(() => {
    try {
      return sessionStorage.getItem(key)
    } catch {
      return null
    }
  })
  const [blocked, setBlocked] = useState(false)
  return (
    <div className="space-y-2 rounded-md border p-3 text-sm">
      <p className="font-medium">
        {labels(request.kind)} · {request.reason}
      </p>
      <p>{t('readingNumber', { id: request.source })}</p>
      <p>{t('returnNumber', { id: request.operation })}</p>
      {request.reply ? (
        <>
          <p role="status">{t('supplementSaved', { id: request.reply.operation })}</p>
          <p>{request.reply.answer}</p>
        </>
      ) : request.pending ? (
        pending ? (
          <>
            <p role="status">{t('supplementPending', { id: pending })}</p>
            <Button type="button" variant="outline" disabled={busy} onClick={check}>
              {t('checkSupplement')}
            </Button>
          </>
        ) : (
          <form
            className="space-y-2"
            onSubmit={(e) => {
              e.preventDefault()
              const answer = String(new FormData(e.currentTarget).get('answer') ?? '').trim()
              if (busy || !answer) return
              try {
                const prior = sessionStorage.getItem(key)
                if (prior) {
                  setPending(prior)
                  return
                }
                const id = crypto.randomUUID()
                sessionStorage.setItem(key, id)
                setPending(id)
                send(id, answer, () => {
                  setPending(null)
                  if (sessionStorage.getItem(key) === id) sessionStorage.removeItem(key)
                })
              } catch {
                setBlocked(true)
              }
            }}
          >
            <label className="block">
              {t('supplement')}
              <textarea
                className="bg-background mt-1 block w-full rounded-md border p-2"
                name="answer"
                required
                maxLength={240}
              />
            </label>
            <p>{t('supplementHint')}</p>
            {blocked && <p role="alert">{t('supplementBlocked')}</p>}
            <Button type="submit" disabled={busy}>
              {t('sendSupplement')}
            </Button>
          </form>
        )
      ) : (
        <p>{t('supplementClosed')}</p>
      )}
    </div>
  )
}
