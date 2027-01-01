'use client'
import { useTranslations } from 'next-intl'
import type { Vocabulary } from '@/contracts/library'
import { Button } from '@/components/ui/button'
import { Link } from '@/i18n/navigation'
import { usePreference } from '../api/library'
import {
  LICENSES,
  needsAttest,
  paths,
  recognizedFields,
  reviewDescription,
  type Draft,
} from '../model/library'
import { eligible, needsChoice, type Row } from '../model/upload'
import { DescriptionForm } from './description-form'

export function UploadReview({
  row,
  prefill,
  vocabulary,
  busy,
  update,
  onPage,
  onSave,
  direct,
}: {
  row: Row
  prefill: Partial<Draft>
  vocabulary: Vocabulary
  busy: boolean
  update: (changes: Partial<Row>) => void
  onPage: (page: number) => void
  onSave: () => void
  direct: boolean
}) {
  const t = useTranslations('library.upload')
  const tl = useTranslations('library.license')
  const preference = usePreference()
  const { draft, confirm, license, attest, comparison, choice, process } = row
  if (!comparison) return null
  const { recognition, candidates } = comparison
  const base = row.previous ?? row.transfer?.base
  const current = base && candidates.find((c) => c.material_id === base.material_id)
  const recognized = recognizedFields(recognition, prefill)
  const review = reviewDescription(draft, vocabulary)
  const attestNeeded = needsAttest('self', license)
  return (
    <fieldset className="min-w-0 space-y-4 text-sm" disabled={busy}>
      <legend className="font-medium break-all">{row.path}</legend>
      <p className="text-muted-foreground text-xs">
        {recognition.fields.length
          ? t('recognized', { count: recognition.fields.length })
          : t('recognizedNothing')}{' '}
        {t('rulesVersion', { version: recognition.rules_version })}
      </p>
      {needsChoice(row) && (
        <section className="space-y-3 rounded-lg border border-amber-300 p-4">
          <p>{t('compareHint')}</p>
          {base && (current || (!row.page && !comparison.more)) && (
            <p role="status">
              {current
                ? t('compareBase', { previous: base.version_no, latest: current.version_no })
                : t('baseUnavailable')}
            </p>
          )}
          <label className="flex items-center gap-2">
            <input
              name="duplicate"
              type="radio"
              checked={choice === null}
              onChange={() => update({ choice: null, process: false })}
            />
            {t('anotherMaterial')}
          </label>
          {candidates.map((c) => {
            const hint = [
              c.subject,
              c.doc_type ? (vocabulary.doc_types[c.doc_type]?.name ?? c.doc_type) : null,
              c.period_start,
              c.period_end,
              c.disclosed_on,
            ]
              .filter(Boolean)
              .join(' · ')
            const option = c.same_content
              ? t('reuse', { name: c.name, version: c.version_no })
              : c.next_version === null
                ? null
                : t('asNewVersion', { name: c.name, version: c.next_version })
            return (
              <div key={c.material_id + c.version_no} className="space-y-1 border-t pt-2 break-all">
                <Link
                  className="text-primary underline"
                  href={paths.library(c.public ? null : 'uploaded', c.material_id, c.version_no)}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {c.name} · v{c.version_no}
                </Link>
                <p>
                  {t(c.public ? 'public' : 'mine')} ·{' '}
                  {t(
                    c.same_content
                      ? c.same_name
                        ? 'sameBoth'
                        : 'sameContent'
                      : c.same_name
                        ? 'sameName'
                        : 'differentNameAndContent',
                  )}{' '}
                  {hint}
                </p>
                {option && (
                  <label className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="duplicate"
                      checked={choice === c}
                      onChange={() => update({ choice: c, process: false, selected: false })}
                    />
                    {option}
                  </label>
                )}
              </div>
            )
          })}
          {row.page > 0 && (
            <Button type="button" variant="outline" onClick={() => onPage(row.page - 1)}>
              {t('previous')}
            </Button>
          )}
          {comparison.more && (
            <Button type="button" variant="outline" onClick={() => onPage(row.page + 1)}>
              {t('next')}
            </Button>
          )}
        </section>
      )}
      {!choice ? (
        <section className="space-y-4 rounded-lg border p-4">
          <div>
            <h2 className="font-medium">{t('describe')}</h2>
            <p className="text-muted-foreground text-xs">{t('describeHint')}</p>
          </div>
          <DescriptionForm
            review={review}
            draft={draft}
            onChange={(next) => {
              update({ draft: next, confirm: false })
            }}
            vocabulary={vocabulary}
            recognized={recognized}
            disabled={busy}
          />
          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              checked={confirm}
              onChange={(event) => update({ confirm: event.target.checked })}
            />
            <span>
              <span className="font-medium">{t('confirm')}</span>
              <span className="text-muted-foreground block text-xs">{t('confirmHint')}</span>
            </span>
          </label>

          <div className="space-y-2 text-sm">
            <span className="font-medium">{tl('title')}</span>
            {LICENSES.map((code) => (
              <label key={code} className="flex items-center gap-2">
                <input
                  type="radio"
                  name="license"
                  checked={license === code}
                  onChange={() => {
                    update({ license: code, attest: false })
                  }}
                />
                {tl(code)}
              </label>
            ))}
            {attestNeeded ? (
              <label className="flex items-start gap-2 rounded-md bg-amber-50 p-2">
                <input
                  type="checkbox"
                  checked={attest}
                  onChange={(event) => update({ attest: event.target.checked })}
                />
                <span>{tl('attest', { license: tl(license) })}</span>
              </label>
            ) : null}
          </div>
        </section>
      ) : null}

      <section className="space-y-3 rounded-lg border p-4 text-sm">
        {!choice?.same_content && (
          <label className="flex items-start gap-2">
            <input
              type="checkbox"
              checked={process}
              onChange={(event) => update({ process: event.target.checked })}
            />
            <span>
              <span className="font-medium">{t('process')}</span>
              <span className="text-muted-foreground block text-xs">{t('processHint')}</span>
            </span>
          </label>
        )}
        {!choice && preference.data ? (
          <p className="text-muted-foreground text-xs">
            {preference.data.upload.length
              ? t('defaultShown', { apps: preference.data.upload.join('、') })
              : t('defaultNotShown')}
          </p>
        ) : null}
        <Button type="button" disabled={busy || !eligible(row, vocabulary)} onClick={onSave}>
          {t('submit')}
        </Button>
        {direct && <p>{t('willReturn')}</p>}
      </section>
    </fieldset>
  )
}
