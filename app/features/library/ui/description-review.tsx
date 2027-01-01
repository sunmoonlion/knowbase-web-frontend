'use client'

import { createContext, useContext, useRef, useState, type ReactNode } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useFormatter, useTranslations } from 'next-intl'
import type { Comparison, Entry, Vocabulary } from '@/contracts/library'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ApiClientError } from '@/lib/common/api-client'
import { compare, descriptionDecision, type Approval } from '../api/description-review'
import { keys } from '../api/library'
import { descriptionBody, draftOf, remember, reviewDescription } from '../model/library'
import { DescriptionForm } from './description-form'
import { ErrorNote } from './error-note'

type Receipt = Awaited<ReturnType<typeof descriptionDecision>>
type Lookup = { operation: string; expected?: Approval }
const Session = createContext<{
  submit: (body: Approval) => void
  recall: (operation: string) => void
  locked: boolean
  feedback: ReactNode
  csrfToken: string
} | null>(null)

// 查回凭据独立于最新详情。写回途中切换内容版，也不能把原回执当作新版本的操作。
export function DescriptionSession({
  material,
  initial,
  accessError,
  csrfToken,
  children,
}: {
  material: string
  initial: string | null
  accessError: unknown
  csrfToken: string
  children: ReactNode
}) {
  const t = useTranslations('library.descriptionReview')
  const format = useFormatter()
  const cache = useQueryClient()
  const [lookup, check] = useState<Lookup | null>(initial ? { operation: initial } : null)
  const [sent, send] = useState<string | null>(null)
  const [saved, save] = useState<Receipt | null>(null)
  const [error, fail] = useState<unknown>(null)
  const busy = useRef(false)
  const panel = useRef<HTMLDivElement>(null)
  const refresh = () => cache.invalidateQueries({ queryKey: keys.all })
  const found = useQuery({
    queryKey: ['description-receipt', material, lookup?.operation],
    enabled: !!lookup,
    retry: false,
    gcTime: 0,
    staleTime: Infinity,
    queryFn: async () => {
      const row = await descriptionDecision(material, lookup!.operation, lookup?.expected)
      void refresh()
      return row
    },
  })
  const receipt = saved ?? (found.isError ? null : found.data)
  const locked = !!sent || (!!lookup && !receipt)
  async function submit(body: Approval) {
    if (locked || busy.current) return
    const operation = crypto.randomUUID()
    remember('descriptionOperation', operation)
    busy.current = true
    send(operation)
    check(null)
    save(null)
    fail(null)
    try {
      save(await descriptionDecision(material, operation, body, csrfToken))
      void refresh()
    } catch (e) {
      if (e instanceof ApiClientError && [400, 401, 403, 404, 409, 422].includes(e.status)) {
        remember('descriptionOperation', null)
        fail(e)
        void refresh()
      } else check({ operation, expected: body })
    } finally {
      busy.current = false
      send(null)
    }
  }
  function recall(operation: string) {
    if (locked || busy.current) return
    remember('descriptionOperation', operation)
    save(null)
    fail(null)
    if (lookup?.operation === operation) void found.refetch()
    else check({ operation })
    panel.current?.focus()
  }
  const revoked =
    accessError instanceof ApiClientError && [401, 403, 404].includes(accessError.status)
  const feedback = (
    <div
      ref={panel}
      tabIndex={-1}
      className="scroll-mt-44 space-y-2 text-sm wrap-anywhere"
      aria-live="polite"
    >
      {revoked ? null : receipt ? (
        <>
          <p>
            {t(receipt.confirmed ? 'confirmed' : 'draft', {
              version: receipt.version,
              revision: receipt.revision,
              time: format.dateTime(new Date(receipt.decided_at), {
                dateStyle: 'short',
                timeStyle: 'short',
              }),
            })}
          </p>
          <p>{t('operation', { id: receipt.operation })}</p>
          {receipt.reason && <p>{receipt.reason}</p>}
          <Differences view={receipt} />
        </>
      ) : locked ? (
        <>
          <p>{t(sent ? 'sending' : 'lookup', { id: sent ?? lookup!.operation })}</p>
          {found.isError && (
            <Button
              type="button"
              variant="outline"
              disabled={found.isFetching}
              onClick={() => void found.refetch()}
            >
              {t('again')}
            </Button>
          )}
        </>
      ) : (
        <ErrorNote error={error} />
      )}
    </div>
  )
  return (
    <Session.Provider value={{ submit, recall, feedback, locked, csrfToken }}>
      {children ?? feedback}
    </Session.Provider>
  )
}

export function DescriptionRecall({ operation }: { operation: string }) {
  const t = useTranslations('library.descriptionReview')
  const { recall, locked } = useContext(Session)!
  return (
    <Button
      type="button"
      variant="link"
      size="sm"
      disabled={locked}
      onClick={() => recall(operation)}
    >
      {t('history', { id: operation.slice(0, 8) })}
    </Button>
  )
}

const fields = {
  subject: 'subject',
  doc_type: 'docType',
  period_start: 'periodStart',
  period_end: 'periodEnd',
  edition: 'edition',
  disclosed_on: 'disclosedOn',
} as const

function Differences({ view, vocabulary }: { view: Comparison; vocabulary?: Vocabulary }) {
  const label = useTranslations('library.form')
  const t = useTranslations('library.descriptionReview')
  const display = (key: string, value: string | null) => {
    if (!value) return label('notSet')
    if (key === 'doc_type') return vocabulary?.doc_types[value]?.name ?? value
    if (key === 'edition') return vocabulary?.editions[value] ?? value
    return value
  }
  return (
    <>
      <p>{t('impact', { uses: view.uses, facts: view.facts })}</p>
      {view.rule && <p>{t('rule', { rule: view.rule })}</p>}
      {view.differences.length ? (
        <ul className="space-y-1">
          {view.differences.map(({ field, before, after }) => (
            <li key={field}>
              {label(fields[field])} · {display(field, before)} → {display(field, after)}
            </li>
          ))}
        </ul>
      ) : (
        <p>{t('same')}</p>
      )}
    </>
  )
}

export function DescriptionSection({
  entry,
  vocabulary,
}: {
  entry: Entry
  vocabulary: Vocabulary
}) {
  const t = useTranslations('library.detail')
  const ts = useTranslations('library.status')
  const tr = useTranslations('library.descriptionReview')
  const d = entry.material.description
  const [draft, setDraft] = useState(() => draftOf(d))
  const [reason, explain] = useState('')
  const { submit, feedback, locked, csrfToken } = useContext(Session)!
  const preview = useMutation({
    retry: false,
    mutationFn: (confirm: boolean) =>
      compare(
        entry.material.material_id,
        {
          version: entry.version.version_no,
          revision: entry.description_revision!,
          description: descriptionBody(draft, confirm),
        },
        csrfToken,
      ),
  })
  const editable = entry.material.mine && entry.description_revision !== null
  const review = reviewDescription(draft, vocabulary)
  const plan = preview.data
  const frozen = locked || preview.isPending || !!plan
  const identity = !!plan?.result.differences.length
  const reset = () => {
    preview.reset()
    explain('')
  }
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
          ...Object.keys(d.attributes).map((k) => 'attributes.' + k),
        ]
      : [],
  )
  return (
    <section className="space-y-3 rounded-lg border p-4">
      <div className="flex items-center justify-between">
        <h3 className="font-medium">{t('description')}</h3>
        <span className="text-xs">
          {ts.has(d.status) ? ts(d.status) : d.status}
          {!d.resolvable && d.status !== 'unconfirmed' ? ' · ' + t('oldVocabulary') : null}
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
        disabled={!editable || frozen}
      />
      {!editable ? (
        <p className="text-muted-foreground text-xs">
          {entry.material.mine ? tr('latest') : t('notOwner')}
        </p>
      ) : plan ? (
        <div className="space-y-3 text-sm wrap-anywhere">
          <h4 className="font-medium">
            {tr('review', { version: plan.result.version, revision: plan.result.revision })}
          </h4>
          <Differences view={plan.result} vocabulary={vocabulary} />
          {plan.result.blocked ? (
            <p role="alert">{tr(plan.result.blocked)}</p>
          ) : identity ? (
            <label className="block">
              {tr('reason')}
              <Input
                maxLength={500}
                required
                value={reason}
                onChange={(e) => explain(e.target.value)}
              />
            </label>
          ) : null}
          <div className="flex flex-wrap gap-2">
            {!plan.result.blocked && (
              <Button
                type="button"
                size="sm"
                disabled={locked || (identity && !reason.trim())}
                onClick={() => {
                  submit({
                    ...plan.body,
                    digest: plan.result.digest,
                    reason: reason.trim() || null,
                  })
                  reset()
                }}
              >
                {t(plan.body.description.confirm ? 'saveConfirm' : 'saveOnly')}
              </Button>
            )}
            <Button type="button" size="sm" variant="outline" onClick={reset}>
              {tr('back')}
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            disabled={frozen || review.blocked || review.missing.length > 0}
            onClick={() => preview.mutate(true)}
          >
            {tr('previewConfirm')}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={frozen || review.blocked}
            onClick={() => preview.mutate(false)}
          >
            {tr('previewDraft')}
          </Button>
        </div>
      )}
      <ErrorNote error={preview.error} />
      {feedback}
    </section>
  )
}
