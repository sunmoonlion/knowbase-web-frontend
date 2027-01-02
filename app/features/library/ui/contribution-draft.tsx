'use client'
import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import { Link } from '@/i18n/navigation'
import { permission } from '@/contracts/contribution-copy'
import type { Application, Draft } from '@/contracts/contributions'
import { paths } from '../model/library'
import { useVersions } from '../api/library'
import type { Edit } from '../api/contributions'

const input = 'block w-full min-h-11 bg-background rounded-md border px-3 py-2 mt-1 text-base'
export function DraftForm({
  material,
  version,
  original,
  edit,
  close,
}: {
  material: string
  version: number
  original?: Application
  edit: Edit
  close?: () => void
}): React.JSX.Element {
  const t = useTranslations('library.contributions')
  const label = useTranslations('contributionCopy')
  const available = useVersions(material)
  const [selected, select] = useState(version)
  const old = original?.disclosure
  const [form, set] = useState<Draft>({
    title: old?.title ?? '',
    body: old?.body ?? '',
    source: old?.source ?? '',
    signature: old?.signature ?? null,
    attachment: !!old?.attachment,
    permission: original?.permission ?? 'unknown',
    evidence: original?.evidence ?? '',
  })
  const item = !available.isError && available.data?.find((v) => v.version_no === selected)
  const canSave =
    !!item && !!form.title.trim() && (form.signature === null || !!form.signature.trim())
  const patch = (changes: Partial<Draft>): void => set((current) => ({ ...current, ...changes }))
  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault()
        if (!canSave || edit.busy) return
        void edit.submit({
          ...form,
          action: 'save',
          material,
          version: selected,
          application: original?.application ?? crypto.randomUUID(),
          revision: original?.revision ?? 0,
        })
      }}
    >
      <p className="text-muted-foreground text-sm">{t('draftHelp')}</p>
      <fieldset disabled={edit.busy} className="min-w-0 space-y-4">
        <div className="flex flex-wrap items-end gap-3">
          <label>
            {label('field.version')}
            <select
              value={selected}
              className={input}
              onChange={(event) => {
                select(Number(event.currentTarget.value))
                patch({ attachment: false, permission: 'unknown', evidence: '' })
              }}
            >
              {!item && <option value={selected}>{t('version', { version: selected })}</option>}
              {!available.isError &&
                available.data?.map((v) => (
                  <option key={v.version_no} value={v.version_no}>
                    {t('version', { version: v.version_no })}
                  </option>
                ))}
            </select>
          </label>
          {item && (
            <Link
              className="inline-flex min-h-11 items-center underline"
              href={paths.library(null, material, selected)}
              target="_blank"
              rel="noopener noreferrer"
            >
              {t('original')}
            </Link>
          )}
        </div>
        {available.isPending ? (
          <p role="status">{t('loading')}</p>
        ) : item ? (
          <p className="text-xs break-all">
            {item.media_type} · SHA-256 {item.sha256}
          </p>
        ) : (
          <div role="alert">
            {label('missing.unavailable')}{' '}
            <Button variant="outline" type="button" onClick={() => void available.refetch()}>
              {t('refresh')}
            </Button>
          </div>
        )}
        {version !== selected && (
          <p role="status" className="text-sm">
            {t('switch', { prior: version, version: selected })}
          </p>
        )}
        <label className="block">
          {label('field.title')}
          <input
            className={input}
            required
            maxLength={180}
            value={form.title}
            onChange={(e) => patch({ title: e.currentTarget.value })}
          />
        </label>
        <label className="block">
          {label('field.body')}
          <textarea
            className={input}
            rows={6}
            maxLength={32000}
            value={form.body}
            onChange={(e) => patch({ body: e.currentTarget.value })}
          />
        </label>
        <label className="block">
          {label('field.source')}
          <textarea
            className={input}
            rows={2}
            maxLength={800}
            value={form.source}
            onChange={(e) => patch({ source: e.currentTarget.value })}
          />
        </label>
        <label className="flex min-h-11 items-center gap-3">
          <input
            className="size-5 shrink-0"
            type="checkbox"
            checked={form.attachment}
            onChange={(e) => patch({ attachment: e.currentTarget.checked })}
          />
          {t('file', { version: selected })}
        </label>
        <label className="flex min-h-11 items-center gap-3">
          <input
            className="size-5"
            type="checkbox"
            checked={form.signature !== null}
            onChange={(e) => patch({ signature: e.currentTarget.checked ? '' : null })}
          />
          {t('sign')}
        </label>
        {form.signature !== null && (
          <label className="block">
            {label('field.signature')}
            <input
              className={input}
              required
              maxLength={100}
              value={form.signature}
              onChange={(e) => patch({ signature: e.currentTarget.value })}
            />
          </label>
        )}
        <label className="block">
          {label('field.permission')}
          <select
            className={input}
            value={form.permission}
            onChange={(e) => patch({ permission: permission.parse(e.currentTarget.value) })}
          >
            {permission.options.map((p) => (
              <option key={p} value={p}>
                {label('permission.' + p)}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          {t('proof')}
          <textarea
            className={input}
            value={form.evidence}
            rows={3}
            maxLength={2000}
            onChange={(e) => patch({ evidence: e.currentTarget.value })}
          />
        </label>
      </fieldset>
      <div className="flex flex-wrap gap-3">
        <Button className="min-h-11" disabled={!canSave || edit.busy} type="submit">
          {t('save')}
        </Button>
        {close && (
          <Button
            className="min-h-11"
            type="button"
            variant="outline"
            disabled={edit.busy}
            onClick={close}
          >
            {t('closeEdit')}
          </Button>
        )}
      </div>
    </form>
  )
}
