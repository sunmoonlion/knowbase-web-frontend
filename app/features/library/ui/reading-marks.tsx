'use client'

import { useQueryClient } from '@tanstack/react-query'
import { useTranslations } from 'next-intl'
import { createContext, useContext, useRef, useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import type {
  MarkChange,
  MarkReceipt,
  ReadingMark,
  ReadingPage,
  ReadingPin,
} from '@/contracts/library'
import { ApiClientError } from '@/lib/common/api-client'
import { markDecision, markKeys } from '../api/library'
import { ReadingSelection } from './reading-reference'
import { remember } from '../model/library'

type Actions = {
  blocked: boolean
  denied: boolean
  clear: () => void
  receipt: MarkReceipt | null
  save: (change: MarkChange, done?: () => void) => void
}
export const Controls = createContext<Actions | null>(null)

// Keep operation results available even if a permission check unmounts the reader.
export function MarkActions({
  initial,
  csrfToken,
  children,
}: {
  initial: string | null
  csrfToken: string
  children: ReactNode
}) {
  const t = useTranslations('library.marks')
  const client = useQueryClient()
  const writing = useRef(false)
  const finish = useRef<(() => void) | undefined>(undefined)
  const [denied, reject] = useState(false)
  const [busy, setBusy] = useState(false)
  const [pending, setPending] = useState(initial)
  const [receipt, setReceipt] = useState<MarkReceipt | null>(null)
  const [error, setError] = useState<'conflict' | 'rejected' | null>(null)
  const alert = useRef<HTMLDivElement>(null)
  async function submit(change?: MarkChange, done?: () => void) {
    if (writing.current || (change && pending)) return
    const operation = pending ?? crypto.randomUUID()
    if (change) {
      remember('markOperation', operation)
      finish.current = done
    }
    writing.current = true
    setBusy(true)
    setError(null)
    setReceipt(null)
    try {
      const row = await markDecision(operation, change, csrfToken)
      setReceipt(row)
      remember('markOperation', null)
      setPending(null)
      finish.current?.()
      finish.current = undefined
      void client.invalidateQueries({ queryKey: [...markKeys, row.item_id, row.version_no] })
    } catch (err) {
      if (
        change &&
        err instanceof ApiClientError &&
        [400, 401, 403, 404, 409, 422].includes(err.status)
      ) {
        remember('markOperation', null)
        finish.current = undefined
        setError(err.status === 409 ? 'conflict' : 'rejected')
        if ([401, 403, 404].includes(err.status)) reject(true)
        void client.invalidateQueries({ queryKey: markKeys })
      } else {
        setPending(operation)
      }
      requestAnimationFrame(() => alert.current?.scrollIntoView?.({ block: 'nearest' }))
    } finally {
      writing.current = false
      setBusy(false)
    }
  }
  return (
    <Controls.Provider
      value={{
        blocked: !!pending || busy,
        receipt,
        denied,
        clear: () => reject(false),
        save: submit,
      }}
    >
      <div className="space-y-4">
        <div ref={alert} role="status" className="text-sm [overflow-wrap:anywhere] empty:hidden">
          {receipt && (
            <p>
              {t('saved', {
                action: t(receipt.action),
                revision: receipt.revision,
                version: receipt.version_no,
              })}{' '}
              · {receipt.operation}
            </p>
          )}
          {pending ? (
            <>
              <p>
                {t('unknown')} · {pending}
              </p>
              <Button type="button" disabled={busy} onClick={() => void submit()}>
                {t('lookup')}
              </Button>
            </>
          ) : (
            error && <p>{t(error)}</p>
          )}
        </div>
        {children}
      </div>
    </Controls.Provider>
  )
}

export function sameReading(mark: ReadingMark, pin?: ReadingPin) {
  return (
    mark.rendition?.kind === pin?.kind &&
    mark.rendition?.rendition_no === pin?.rendition_no &&
    mark.rendition?.sha256 === pin?.sha256
  )
}

export function MarkList({ marks, go }: { marks: ReadingMark[]; go: (mark: ReadingMark) => void }) {
  const t = useTranslations('library.marks')
  const names = useTranslations('library.readings')
  const control = useContext(Controls)!
  if (!marks.length) return null
  return (
    <details className="min-w-0 rounded-lg border p-2 text-sm">
      <summary className="cursor-pointer p-1">{t('mine', { count: marks.length })}</summary>
      {marks.map((m) => (
        <div
          key={m.mark_id}
          className="flex flex-wrap items-center gap-2 border-t py-2 [overflow-wrap:anywhere]"
        >
          <Button
            type="button"
            variant="outline"
            className="h-auto whitespace-normal"
            onClick={() => go(m)}
          >
            {t(m.kind)} ·{' '}
            {m.rendition ? names(m.rendition.kind) + ' v' + m.rendition.rendition_no : t('source')}{' '}
            · {t('row', { sheet: m.sheet + 1, number: m.number })}
          </Button>
          <span>
            {t('revision', { revision: m.revision })} {m.note}
          </span>
          {m.kind !== 'position' && (
            <Button
              type="button"
              variant="ghost"
              disabled={control.blocked}
              onClick={() =>
                control.save({ action: 'remove', mark_id: m.mark_id, expected: m.revision })
              }
            >
              {t('remove')}
            </Button>
          )}
        </div>
      ))}
    </details>
  )
}

type RangeDraft = {
  start: number
  end: number
  number: number
  note: string
  original?: ReadingMark
}

function selected(container: HTMLElement | null): RangeDraft | null {
  const selection = window.getSelection()
  if (!container || !selection || selection.rangeCount !== 1 || selection.isCollapsed) return null
  const range = selection.getRangeAt(0)
  const row = range.startContainer.parentElement?.closest<HTMLElement>('[data-reading-number]')
  if (!row || !container.contains(row) || !row.contains(range.endContainer)) return null
  const before = range.cloneRange()
  before.selectNodeContents(row)
  before.setEnd(range.startContainer, range.startOffset)
  const start = Array.from(before.toString()).length
  const end = start + Array.from(range.toString()).length
  return end > start ? { start, end, number: Number(row.dataset.readingNumber), note: '' } : null
}

export function useNote(focus?: ReadingMark) {
  const [draft, setDraft] = useState<RangeDraft | null>(() =>
    focus && focus.start !== null && focus.end !== null
      ? { ...focus, start: focus.start, end: focus.end, original: focus }
      : null,
  )
  return [draft, setDraft] as const
}

export function MarkEditor({
  page,
  marks,
  focus,
  container,
  editor,
}: {
  editor: ReturnType<typeof useNote>
  page: ReadingPage
  marks: ReadingMark[]
  focus?: ReadingMark
  container: React.RefObject<HTMLElement | null>
}) {
  const t = useTranslations('library.marks')
  const control = useContext(Controls)!
  const position = marks.find(
    (m) =>
      m.kind === 'position' &&
      sameReading(m, page.rendition ?? undefined) &&
      m.sheet === page.sheet,
  )
  const [number, setNumber] = useState(focus?.number ?? page.rows[0]?.number)
  const [draft, setDraft] = editor
  const [invalid, setInvalid] = useState(false)
  const previous = draft?.original
  const latest = previous && marks.find((m) => m.mark_id === previous.mark_id)
  const conflict = previous && previous.revision !== latest?.revision
  if (!page.rows.length) return null
  const proof = { read_id: page.read_id, number }
  return (
    <section className="space-y-2 border-t pt-2" aria-label={t('title')}>
      {control.receipt &&
        marks.some(
          (m) => m.mark_id === control.receipt?.mark_id && m.revision === control.receipt.revision,
        ) && (
          <p role="status">
            {t('saved', {
              action: t(control.receipt.action),
              revision: control.receipt.revision,
              version: control.receipt.version_no,
            })}
          </p>
        )}
      <div className="flex flex-wrap items-center gap-2">
        <label>
          {t('place')}{' '}
          <select
            className="bg-background rounded border p-2"
            value={number}
            onChange={(e) => setNumber(Number(e.target.value))}
          >
            {page.rows.map((r) => (
              <option key={r.number} value={r.number}>
                {r.number}
              </option>
            ))}
          </select>
        </label>
        <Button
          type="button"
          variant="outline"
          disabled={control.blocked}
          onClick={() =>
            control.save({ ...proof, action: 'position', expected: position?.revision ?? 0 })
          }
        >
          {t('position')}
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={control.blocked}
          onClick={() => control.save({ ...proof, action: 'bookmark', expected: 0 })}
        >
          {t('bookmark')}
        </Button>
        {page.kind !== 'table' && !draft && (
          <Button
            type="button"
            variant="outline"
            onPointerDown={(e) => e.preventDefault()}
            onClick={() => {
              const next = selected(container.current)
              setInvalid(!next)
              if (next) setDraft(next)
            }}
          >
            {t('select')}
          </Button>
        )}
      </div>
      <ReadingSelection
        page={page}
        number={draft?.number ?? number}
        start={draft?.start}
        end={draft?.end}
        disabled={invalid || control.blocked || control.denied}
      />
      {invalid && <p role="alert">{t('invalid')}</p>}
      {draft && (
        <div className="space-y-2 [overflow-wrap:anywhere]">
          <p>{t('span', { number: draft.number, start: draft.start + 1, end: draft.end })}</p>
          {conflict && (
            <p role="alert">
              {latest
                ? t('latest', { note: latest.note, revision: latest.revision })
                : t('removed')}
            </p>
          )}
          <label>
            {t('note')}
            <textarea
              className="block w-full rounded border p-2"
              value={draft.note}
              maxLength={2000}
              disabled={control.blocked}
              onChange={(e) => setDraft({ ...draft, note: e.target.value })}
            />
          </label>
          <Button
            type="button"
            disabled={control.blocked}
            onClick={() =>
              control.save(
                previous && !conflict
                  ? {
                      action: 'edit',
                      mark_id: previous.mark_id,
                      expected: previous.revision,
                      note: draft.note,
                    }
                  : {
                      action: 'highlight',
                      start: draft.start,
                      end: draft.end,
                      number: draft.number,
                      read_id: page.read_id,
                      note: draft.note,
                      expected: 0,
                    },
                () => setDraft(null),
              )
            }
          >
            {t(conflict ? 'copy' : previous ? 'edit' : 'highlight')}
          </Button>
          <Button
            type="button"
            variant="ghost"
            disabled={control.blocked}
            onClick={() => setDraft(null)}
          >
            {t('cancel')}
          </Button>
        </div>
      )}
    </section>
  )
}
