'use client'

import { useTranslations } from 'next-intl'

import { ClassificationFields } from './classification-fields'
import type { Vocabulary } from '@/contracts/library'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

import {
  isPeriodic,
  classOf,
  multiText,
  periodForYear,
  type reviewDescription,
  type Draft,
} from '../model/library'

const selectClass =
  'h-8 w-full rounded-lg border border-input bg-transparent px-2 text-sm outline-none focus-visible:border-ring'

// 描述表单（0044 第 2.2 节，接词表各维度，0049 第六节）：类型分大类、细类从词表取，
// 不写死；识别出来、还没确认的栏标「待确认」。研报才有研报的几维。
export function DescriptionForm({
  draft,
  onChange,
  vocabulary,
  recognized,
  review,
  disabled = false,
}: {
  draft: Draft
  onChange: (draft: Draft) => void
  vocabulary: Vocabulary
  review: ReturnType<typeof reviewDescription>
  recognized: Set<string>
  disabled?: boolean
}) {
  const t = useTranslations('library.form')
  const set = (patch: Partial<Draft>) => onChange({ ...draft, ...patch })
  const { fields } = review
  const label = (code: string) =>
    t.has(code)
      ? t(code)
      : (vocabulary.attributes.find((rule) => rule.code === code)?.label ?? code)
  const edit = (key: string, value: string | string[]) => {
    const attributes = { ...draft.attributes }
    if (value.length) attributes[key] = value
    else delete attributes[key]
    set({
      attributes,
      classification_revision: draft.classification_revision ?? vocabulary.classification_revision,
    })
  }
  const periodic = isPeriodic(vocabulary, draft.doc_type)
  const pending = (field: string) =>
    recognized.has(field) ? (
      <span className="ml-1 rounded bg-amber-100 px-1 text-[0.7rem] text-amber-900">
        {t('pending')}
      </span>
    ) : null
  const classes = Object.entries(vocabulary.doc_classes)
  const toggle = (values: string[], value: string) =>
    values.includes(value) ? values.filter((v) => v !== value) : [...values, value]

  return (
    <fieldset disabled={disabled} className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
      <label className="space-y-1 text-sm">
        <span className="font-medium">
          {t('docType')}
          {pending('doc_type')}
        </span>
        <select
          className={selectClass}
          value={draft.doc_type}
          onChange={(event) => set({ doc_type: event.target.value, partialYear: undefined })}
        >
          <option value="">{t('notSet')}</option>
          {classes.map(([code, item]) => (
            <optgroup key={code} label={item.name}>
              {Object.entries(vocabulary.doc_types)
                .filter(([, type]) => type.class === code)
                .map(([typeCode, type]) => (
                  <option key={typeCode} value={typeCode}>
                    {type.name}
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
      </label>
      <label className="space-y-1 text-sm">
        <span className="font-medium">
          {t('subject')}
          {pending('subject')}
        </span>
        <Input
          value={draft.subject}
          maxLength={64}
          placeholder={t('subjectPlaceholder')}
          onChange={(event) => set({ subject: event.target.value })}
        />
      </label>

      {periodic ? (
        <label className="space-y-1 text-sm">
          <span className="font-medium">
            {t('reportYear')}
            {pending('period')}
          </span>
          <Input
            inputMode="numeric"
            maxLength={4}
            value={draft.partialYear ?? draft.period_end.slice(0, 4)}
            placeholder="2025"
            onChange={(event) => {
              const year = event.target.value
              if (!/^\d{0,4}$/.test(year)) return
              const period = periodForYear(vocabulary, draft.doc_type, year)
              set({
                period_start: period?.period_start ?? '',
                period_end: period?.period_end ?? '',
                partialYear: period || !year ? undefined : year,
              })
            }}
          />
          {draft.period_start ? (
            <span className="text-muted-foreground block text-xs">
              {t('period', { start: draft.period_start, end: draft.period_end })}
            </span>
          ) : null}
        </label>
      ) : (
        <div className="space-y-1 text-sm">
          <span className="font-medium">
            {t('periodRange')}
            {pending('period')}
          </span>
          <div className="grid gap-2">
            <Input
              type="date"
              aria-label={t('periodStart')}
              value={draft.period_start}
              onChange={(event) => set({ period_start: event.target.value })}
            />
            <Input
              type="date"
              aria-label={t('periodEnd')}
              value={draft.period_end}
              onChange={(event) => set({ period_end: event.target.value })}
            />
          </div>
        </div>
      )}
      <label className="space-y-1 text-sm">
        <span className="font-medium">
          {t('disclosedOn')}
          {pending('disclosed_on')}
        </span>
        <Input
          type="date"
          value={draft.disclosed_on}
          onChange={(event) => set({ disclosed_on: event.target.value })}
        />
      </label>

      <label className="space-y-1 text-sm">
        <span className="font-medium">
          {t('edition')}
          {pending('edition')}
        </span>
        <select
          className={selectClass}
          value={draft.edition}
          onChange={(event) => set({ edition: event.target.value })}
        >
          {Object.entries(vocabulary.editions).map(([code, name]) => (
            <option key={code} value={code}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <ClassificationFields
        vocabulary={vocabulary}
        value={draft}
        set={set}
        pending={pending('industry')}
      />
      <label className="space-y-1 text-sm">
        <span className="font-medium">
          {t('language')}
          {pending('language')}
        </span>
        <select
          className={selectClass}
          value={draft.language}
          onChange={(event) => set({ language: event.target.value })}
        >
          <option value="">{t('notSet')}</option>
          {Object.entries(vocabulary.languages).map(([code, name]) => (
            <option key={code} value={code}>
              {name}
            </option>
          ))}
        </select>
      </label>

      <div className="space-y-1 text-sm sm:col-span-2">
        <span className="font-medium">
          {t('topics')}
          {pending('topics')}
        </span>
        <div className="flex flex-wrap gap-x-3 gap-y-1">
          {Object.entries(vocabulary.topics).map(([code, name]) => (
            <label key={code} className="inline-flex items-center gap-1">
              <input
                type="checkbox"
                checked={draft.topics.includes(code)}
                onChange={() => set({ topics: toggle(draft.topics, code) })}
              />
              {name}
            </label>
          ))}
        </div>
      </div>

      {review.incompatible.length > 0 ? (
        <div
          className="space-y-2 rounded-lg border border-amber-500 p-3 text-sm sm:col-span-2"
          role="alert"
        >
          <p>{t('unavailableFields')}</p>
          {review.incompatible.map((key) => {
            const raw = draft.attributes[key]
            const choices = vocabulary.attributes.find((rule) => rule.code === key)?.choices
            const value = (Array.isArray(raw) ? raw : [raw])
              .map((code) => choices?.find((c) => c.code === code)?.label ?? code)
              .join('、')
            return (
              <div key={key} className="flex flex-wrap items-center justify-between gap-2">
                <span className="min-w-0 break-all">
                  {t('priorValue', { field: label(key), value })}
                </span>
                <Button type="button" variant="outline" size="sm" onClick={() => edit(key, '')}>
                  {t('removeField', { field: label(key) })}
                </Button>
              </div>
            )
          })}
        </div>
      ) : null}
      {fields.length > 0 && (
        <div className="grid gap-3 rounded-lg border p-3 sm:col-span-2 sm:grid-cols-2">
          <p className="text-muted-foreground text-xs sm:col-span-2">{t('researchHint')}</p>
          {fields.map((rule) => {
            const key = rule.code,
              raw = draft.attributes[key] ?? ''
            const title = label(key),
              multi = rule.operator === 'includes',
              offered = rule.choices,
              issue = review.issues[key]
            const heading = (
              <span className="font-medium">
                {title}
                {rule.required && (
                  <span
                    className={
                      review.missing.includes(key) ? 'text-amber-700' : 'text-muted-foreground'
                    }
                  >
                    {' '}
                    · {t('requiredAttribute')}
                  </span>
                )}
                {pending('attributes.' + key)}
              </span>
            )
            const many = Array.isArray(raw) ? raw : []
            if (offered.length && multi)
              return (
                <fieldset key={key} className="min-w-0 text-sm sm:col-span-2">
                  <legend>{heading}</legend>
                  <div className="flex flex-wrap gap-x-3">
                    {offered.map(({ code, label }) => (
                      <label className="inline-flex min-h-9 items-center gap-1" key={code}>
                        <input
                          type="checkbox"
                          checked={many.includes(code)}
                          onChange={() => edit(key, toggle(many, code))}
                        />
                        {label}
                      </label>
                    ))}
                  </div>
                </fieldset>
              )
            return (
              <label key={key} className="space-y-1 text-sm">
                {heading}
                {offered.length ? (
                  <select
                    className={selectClass}
                    value={typeof raw === 'string' ? raw : ''}
                    onChange={(e) => edit(key, e.target.value)}
                  >
                    <option value="">—</option>
                    {offered.map(({ code, label }) => (
                      <option key={code} value={code}>
                        {label}
                      </option>
                    ))}
                  </select>
                ) : (
                  <Input
                    value={Array.isArray(raw) ? raw.join('、') : raw}
                    maxLength={multi ? undefined : rule.max_text}
                    placeholder={multi ? t('analystsPlaceholder') : undefined}
                    onChange={(e) => edit(key, multi ? multiText(e.target.value) : e.target.value)}
                  />
                )}
                {issue && (
                  <span role="alert">
                    {t(issue, { limit: issue === 'tooMany' ? rule.max_items : rule.max_text })}
                  </span>
                )}
              </label>
            )
          })}
        </div>
      )}
    </fieldset>
  )
}
