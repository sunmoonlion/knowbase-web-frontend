'use client'

import { useSearchParams } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { useRef, useState, type RefObject } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { Folder, FolderReceipt, Organize } from '@/contracts/library'
import { ApiClientError } from '@/lib/common/api-client'
import { libraryLocation } from '@/lib/library-location'
import { errorCode, useFolders } from '../api/library'
import { remember, type KnowledgeView } from '../model/library'

type Row = { material_id: string; version_no: number; name: string }
type Action = Organize['action']
type Draft = {
  action: Action
  folder?: string
  destination: string
  name: string
  rows: Row[]
  selection: string
}
export type FolderDrag = { rows: Row[] } | { folder: string }
type Props = {
  mode: KnowledgeView
  switchMode: (next: KnowledgeView) => void
  csrfToken: string
  active: string | null
  targets: Row[]
  actionsRef: RefObject<HTMLDivElement | null>
  dragged: RefObject<FolderDrag | null>
  onSelect: (folder: string | null) => void
  onResult: (items: FolderReceipt['results']) => void
}

function pathOf(items: Map<string, Folder>, id: string) {
  const path = []
  let item = items.get(id)
  while (item && path.length < items.size) {
    path.push(item.name)
    item = item.parent ? items.get(item.parent) : undefined
  }
  return path.reverse().join(' / ')
}

export function LibraryFolders({
  mode,
  switchMode,
  csrfToken,
  active,
  targets,
  actionsRef,
  onSelect,
  onResult,
  dragged,
}: Props) {
  const t = useTranslations('library.folders')
  const shelf = useTranslations('library.shelf')
  const search = useSearchParams()
  const [pending, setPending] = useState(() => libraryLocation(search)?.folderOperation ?? null)
  const { tree, lookup, preview, save } = useFolders(csrfToken, pending)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [completed, setCompleted] = useState<FolderReceipt | null>(null)
  const [names, setNames] = useState(new Map<string, string>())
  const [error, setError] = useState('')
  const writing = useRef(false)
  const list = tree.isSuccess ? tree.data.items : []
  const items = new Map(list.map((f) => [f.id, f]))
  const selected = active ? items.get(active) : undefined
  const busy = preview.isPending || save.isPending || tree.isFetching
  const choices = list
    .map((f) => ({ id: f.id, path: pathOf(items, f.id) }))
    .sort((a, b) => a.path.localeCompare(b.path))
  // 只展开当前路径及下一层，移动时仍可选择目录树的任意位置。
  const path = new Set<string>()
  for (
    let node = selected;
    node && !path.has(node.id);
    node = node.parent ? items.get(node.parent) : undefined
  )
    path.add(node.id)
  const visible = choices.filter(
    ({ id }) => path.has(id) || items.get(id)?.parent === (selected?.id ?? null),
  )
  const impact = preview.data
  const receipt = lookup.isSuccess ? lookup.data : completed
  const focusTarget = { ref: actionsRef, tabIndex: -1 }
  const selection = targets.map((row) => row.material_id + ':' + row.version_no).join(',')
  // 勾选变化只撤掉未提交的资料整理，保留目录编辑和在途回执。
  if (draft?.rows.length && draft.selection !== selection && !save.isPending && !pending) {
    setDraft(null)
  }

  function change(value: Draft | null) {
    preview.reset()
    setNames(new Map())
    setError('')
    setCompleted(null)
    setDraft(value)
  }
  function start(action: Action, destination?: string, drag?: FolderDrag) {
    const source = drag && 'folder' in drag ? items.get(drag.folder) : selected
    const rows = drag && 'rows' in drag ? drag.rows : targets
    change({
      action,
      selection,
      folder: action === 'create' || action === 'add' ? undefined : source?.id,
      destination:
        destination ??
        (action === 'create' ? source?.id : action === 'move' ? source?.parent : null) ??
        '',
      name: action === 'rename' ? (source?.name ?? '') : '',
      rows: ['add', 'remove', 'transfer'].includes(action) ? rows : [],
    })
  }
  function fail(err: unknown) {
    const code = errorCode(err)
    setError(
      code === 'folder_cycle'
        ? 'cycle'
        : code === 'folder_name_used'
          ? 'duplicate'
          : code === 'folder_changed' || (err instanceof ApiClientError && err.status === 404)
            ? 'changed'
            : 'rejected',
    )
    preview.reset()
    void tree.refetch()
  }
  function review() {
    if (!draft || !tree.isSuccess || busy || tree.isFetching) return
    const req: Organize = {
      revision: tree.data.revision,
      action: draft.action,
      folder: draft.folder,
      name: draft.name.trim() || undefined,
      destination: draft.destination || undefined,
      targets: draft.rows.map(({ material_id, version_no }) => ({ material_id, version_no })),
    }
    setError('')
    preview.mutate(req, { onError: fail })
  }
  function finish(value: FolderReceipt) {
    remember('folderOperation', null)
    setPending(null)
    setNames(new Map((draft?.rows ?? []).map((row) => [row.material_id, row.name])))
    setDraft(null)
    setCompleted(value)
    preview.reset()
    if (value.results.length) onResult(value.results)
    else onSelect(value.selected)
  }
  function confirm() {
    if (!impact || !preview.variables || busy || writing.current) return
    const operation_id = crypto.randomUUID()
    remember('folderOperation', operation_id)
    writing.current = true
    save.mutate(
      { operation_id, request: preview.variables, preview_id: impact.preview_id },
      {
        onSuccess: finish,
        onError: (err) => {
          if (
            err instanceof ApiClientError &&
            [400, 401, 403, 404, 409, 422].includes(err.status)
          ) {
            remember('folderOperation', null)
            fail(err)
          } else setPending(operation_id)
        },
        onSettled: () => {
          writing.current = false
        },
      },
    )
  }
  const nameNeeded = draft && ['create', 'rename'].includes(draft.action)
  const destinationNeeded = draft && ['create', 'move', 'add', 'transfer'].includes(draft.action)
  const mustSelect = draft && ['add', 'transfer'].includes(draft.action)
  const blocked = pending !== null || busy || !tree.isSuccess || !!draft
  const views = (
    <div role="group" aria-label={shelf('browse')} className="flex flex-wrap gap-2">
      {(['directory', 'categories'] as const).map((next) => (
        <Button
          type="button"
          key={next}
          aria-pressed={mode === next}
          variant={mode === next ? 'secondary' : 'outline'}
          disabled={!!draft || pending !== null || save.isPending}
          onClick={() => {
            if (mode !== next) switchMode(next)
          }}
        >
          {shelf(next)}
        </Button>
      ))}
    </div>
  )
  if (mode === 'categories') return views
  return (
    <section aria-label={t('tree')} className="min-w-0 space-y-2 text-sm [overflow-wrap:anywhere]">
      {views}
      <div className="flex flex-wrap gap-1">
        {[{ id: '', path: t('all') }, { id: 'unfiled', path: t('unfiled') }, ...visible].map(
          ({ id, path }) => (
            <button
              type="button"
              className="aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground max-w-full rounded-lg border px-3 py-2 text-left"
              key={id}
              aria-current={(active ?? '') === id ? 'page' : undefined}
              disabled={!!draft || !!pending}
              draggable={items.has(id)}
              onClick={() => {
                change(null)
                onSelect(id || null)
              }}
              onDragStart={(event) => {
                if (!items.has(id)) return
                event.dataTransfer.effectAllowed = 'move'
                event.dataTransfer.setData('application/x-library', 'folder')
                dragged.current = { folder: id }
              }}
              onDragEnd={() => {
                dragged.current = null
              }}
              onDragOver={(event) => {
                if (dragged.current && items.has(id) && !blocked) event.preventDefault()
              }}
              onDrop={(event) => {
                event.preventDefault()
                const drag = dragged.current
                dragged.current = null
                if (!drag || !items.has(id) || blocked) return
                start('folder' in drag ? 'move' : selected ? 'transfer' : 'add', id, drag)
              }}
            >
              {path}
            </button>
          ),
        )}
      </div>
      {tree.isError && (
        <p role="alert">
          {t('offline')}{' '}
          <Button variant="outline" onClick={() => void tree.refetch()}>
            {t('check')}
          </Button>
        </p>
      )}
      {tree.isSuccess && active && active !== 'unfiled' && !selected && (
        <p role="status">{t('changed')}</p>
      )}
      {!draft && !pending && (
        <div {...focusTarget} className="flex flex-wrap gap-2">
          {(['create', 'rename', 'move', 'delete', 'add', 'transfer', 'remove'] as const).map(
            (action) => {
              if (action !== 'create' && action !== 'add' && !selected) return null
              if (['add', 'transfer', 'remove'].includes(action) && !targets.length) return null
              return (
                <Button
                  key={action}
                  size="sm"
                  variant="outline"
                  disabled={blocked}
                  onClick={() => start(action)}
                >
                  {t(action)}
                </Button>
              )
            },
          )}
        </div>
      )}
      {pending && !lookup.isSuccess && (
        <div {...focusTarget} role="status">
          {t('unknown', { id: pending })}{' '}
          <Button
            variant="outline"
            disabled={lookup.isFetching}
            onClick={() => void lookup.refetch()}
          >
            {t('check')}
          </Button>
        </div>
      )}
      {receipt && (
        <div
          {...(pending && lookup.isSuccess ? focusTarget : {})}
          role="status"
          className="rounded-lg border p-3"
        >
          <p>{t('done', { id: receipt.operation_id })}</p>
          {receipt.results.map((row) => (
            <p key={row.material_id}>
              {draft?.rows.find((r) => r.material_id === row.material_id)?.name ??
                names.get(row.material_id) ??
                row.material_id}{' '}
              · v{row.version_no} · {t(row.status === 'changed' ? 'applied' : row.status)}
            </p>
          ))}
          {pending && (
            <Button
              onClick={() => {
                finish(receipt)
                void tree.refetch()
              }}
            >
              {t('back')}
            </Button>
          )}
        </div>
      )}
      {draft && !pending && (
        <div {...focusTarget} className="bg-muted space-y-2 rounded-lg p-3">
          <h3 className="font-semibold">
            {t(draft.action)}
            {draft.folder ? ' · ' + pathOf(items, draft.folder) : ''}
          </h3>
          {nameNeeded && (
            <Input
              aria-label={t('name')}
              maxLength={120}
              disabled={busy}
              placeholder={t('name')}
              value={draft.name}
              onChange={(e) => change({ ...draft, name: e.target.value })}
            />
          )}
          {destinationNeeded && (
            <label className="block">
              {t('destination')}{' '}
              <select
                className="bg-background h-10 max-w-full rounded-lg border px-2"
                disabled={busy}
                value={draft.destination}
                onChange={(e) => change({ ...draft, destination: e.target.value })}
              >
                <option value="">{mustSelect ? t('choose') : t('root')}</option>
                {choices
                  .filter((c) => c.id !== draft.folder)
                  .map((c) => (
                    <option value={c.id} key={c.id}>
                      {c.path}
                    </option>
                  ))}
              </select>
            </label>
          )}
          {draft.rows.map((row, i) => (
            <p key={row.material_id}>
              {row.name} · v{row.version_no}{' '}
              {impact &&
                t(impact.results[i].status === 'changed' ? 'willChange' : impact.results[i].status)}
            </p>
          ))}
          {error && <p role="alert">{t(error)}</p>}
          {impact && (
            <div role="status">
              {impact.subtree.map((id) => (
                <p key={id}>{pathOf(items, id)}</p>
              ))}
              <p>{t('effect', { n: impact.affected, left: impact.unfiled })}</p>
              <p>{t('rights')}</p>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            {impact ? (
              <Button disabled={busy} onClick={confirm}>
                {t('confirm')}
              </Button>
            ) : (
              <Button
                disabled={
                  busy ||
                  !tree.isSuccess ||
                  !!(nameNeeded && !draft.name.trim()) ||
                  !!(mustSelect && !draft.destination)
                }
                onClick={review}
              >
                {t('preview')}
              </Button>
            )}
            <Button variant="outline" disabled={busy} onClick={() => change(null)}>
              {t('cancel')}
            </Button>
          </div>
        </div>
      )}
    </section>
  )
}
