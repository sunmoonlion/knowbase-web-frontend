'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { ResearchFilter } from './asset-filters'
import type { Vocabulary } from '@/contracts/library'
import {
  DISPLAY_APPS,
  EMPTY_FILTERS,
  visibleFields,
  isPeriodic,
  type Filters,
} from '../model/library'

const selectClass = 'h-8 max-w-full rounded-lg border border-input bg-transparent px-2 text-sm'
type Options = Record<string, string>

export function ShelfFilters({
  byType,
  industry,
  filters: f,
  set,
  vocabulary: v,
  years,
  counts,
  category,
  clearCategory,
}: {
  byType: boolean
  industry: ResearchFilter
  filters: Filters
  set: (patch: Partial<Filters>) => void
  vocabulary?: Vocabulary
  years?: number[]
  counts?: Record<string, number>
  category: string | null
  clearCategory: () => void
}) {
  const t = useTranslations('library.shelf')
  const form = useTranslations('library.form')
  const specialty = useTranslations('specialty')
  const tc = useTranslations('library.categories')
  const classes = Object.entries(v?.doc_classes ?? {})
  const types = Object.entries(v?.doc_types ?? {}).filter(([, type]) => type.class === f.docClass)
  const basis = (code: string) => (t.has('basisNames.' + code) ? t('basisNames.' + code) : code)
  const [proposal, setProposal] = useState<{
    name: string
    patch: Partial<Filters>
    removed: string[]
  } | null>(null)
  const fields = visibleFields(v, f.docClass, f.attributes?.values ?? {})
  const label = (code: string) =>
    form.has(code) ? form(code) : (v?.attributes.find((x) => x.code === code)?.label ?? code)
  const update = (code: string, raw: string) => {
    if (!v) return
    const values = { ...f.attributes?.values }
    if (raw.trim()) values[code] = raw
    else delete values[code]
    const applicable = visibleFields(v, f.docClass, values)
    const removed: string[] = []
    for (const [key, value] of Object.entries(values)) {
      if (applicable.some((r) => r.code === key)) continue
      const choice = v.attributes.find((r) => r.code === key)?.choices.find((c) => c.code === value)
      removed.push(form('priorValue', { field: label(key), value: choice?.label ?? value }))
      delete values[key]
    }
    const patch = {
      attributes: Object.keys(values).length
        ? { revision: f.attributes?.revision ?? v.classification_revision, values }
        : null,
    }
    if (removed.length) {
      const name =
        v.attributes.find((r) => r.code === code)?.choices.find((c) => c.code === raw)?.label ??
        label(code)
      setProposal({ name, patch, removed })
    } else set(patch)
  }
  function yearKind(group: string, code: string) {
    if (code) return isPeriodic(v, code) ? 'reportYear' : 'publicYear'
    const choices = Object.keys(v?.doc_types ?? {}).filter(
      (key) => v?.doc_types[key].class === group,
    )
    if (!choices.length) return 'mixedYear'
    if (choices.every((key) => isPeriodic(v, key))) return 'reportYear'
    return choices.some((key) => isPeriodic(v, key)) ? 'mixedYear' : 'publicYear'
  }
  const year = yearKind(f.docClass, f.docType)
  const yearLabel = t(year)
  function choose(docClass: string, docType: string, name: string) {
    const patch: Partial<Filters> = { docClass, docType }
    const removed: string[] = []
    if (f.year && year !== yearKind(docClass, docType)) {
      removed.push(form('priorValue', { field: yearLabel, value: f.year }))
      patch.year = ''
    }
    if (docClass !== f.docClass && f.attributes) {
      for (const [key, value] of Object.entries(f.attributes.values)) {
        const item = v?.attributes
          .find((r) => r.code === key)
          ?.choices.find((c) => c.code === value)
        removed.push(form('priorValue', { field: label(key), value: item?.label ?? value }))
      }
      patch.attributes = null
    }
    if (removed.length) setProposal({ name, patch, removed })
    else set(patch)
  }
  if (proposal)
    return (
      <section
        className="space-y-2 rounded-lg border border-amber-500 p-3 text-sm"
        aria-label={t('filters')}
      >
        <p role="alert">{form('switchReview', { name: proposal.name })}</p>
        <ul>
          {proposal.removed.map((text) => (
            <li key={text} className="break-all">
              {text}
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={() => setProposal(null)}>
            {form('keepFilters')}
          </Button>
          <Button
            type="button"
            onClick={() => {
              set(proposal.patch)
              setProposal(null)
            }}
          >
            {form('removeAndSwitch')}
          </Button>
        </div>
      </section>
    )
  const advanced = [
    industry.summary && form('priorValue', { field: form('industry'), value: industry.summary }),
    f.basis && basis(f.basis),
    v?.topics[f.topic] ?? f.topic,
    ...Object.entries(f.attributes?.values ?? {}).map(([key, value]) => {
      const item = v?.attributes.find((r) => r.code === key)?.choices.find((c) => c.code === value)
      return form('priorValue', { field: label(key), value: item?.label ?? value })
    }),
    v?.formats[f.dataFormat] ?? f.dataFormat,
    f.shownTo === 'market'
      ? t('use.market')
      : f.shownTo === 'none'
        ? t('shownNowhere')
        : f.shownTo.replace(/^app:/, ''),
  ]
    .filter(Boolean)
    .join(' · ')
  function select(
    field: keyof Omit<Filters, 'unconfirmed' | 'attributes'>,
    label: string,
    options: Options,
  ) {
    const value = f[field]
    return (
      <select
        className={selectClass}
        aria-label={label}
        value={value}
        onChange={(event) => {
          if (field === 'basis' && category) clearCategory()
          set({ [field]: event.target.value })
        }}
      >
        <option value="">{label}</option>
        {value && !Object.hasOwn(options, value) && <option value={value}>{value}</option>}
        {Object.entries(options).map(([id, name]) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </select>
    )
  }
  function row(field: 'docClass' | 'docType', choices: [string, { name: string }][]) {
    return (
      <div
        role="group"
        aria-label={t(field === 'docClass' ? 'filterClass' : 'filterType')}
        className="flex gap-1 overflow-x-auto"
      >
        {([['', { name: t('all') }], ...choices] as typeof choices).map(([value, item]) => (
          <Button
            key={value}
            type="button"
            size="sm"
            aria-pressed={f[field] === value}
            variant={f[field] === value ? 'secondary' : 'ghost'}
            onClick={() => {
              if (f[field] === value) return
              const docClass = field === 'docClass' ? value : f.docClass
              const docType = field === 'docType' ? value : ''
              choose(docClass, docType, item.name)
            }}
          >
            {item.name}
          </Button>
        ))}
      </div>
    )
  }
  return (
    <section aria-label={t('filters')} className="min-w-0 space-y-2 text-sm">
      {byType && classes.length > 0 && row('docClass', classes)}
      {f.docClass && row('docType', types)}
      <div className="flex flex-wrap items-center gap-2">
        <Input
          className="w-40"
          aria-label={t('filterSubject')}
          placeholder={t('filterSubject')}
          value={f.subject}
          maxLength={64}
          onChange={(event) => set({ subject: event.target.value })}
        />
        <select
          className={selectClass}
          aria-label={yearLabel}
          value={f.year}
          onChange={(e) => set({ year: e.target.value })}
        >
          <option value="">{yearLabel}</option>
          {(years ?? (f.year ? [Number(f.year)] : [])).map((year) => (
            <option key={year} value={year}>
              {year}
            </option>
          ))}
        </select>
        {fields.map(({ code, choices, max_text }) => {
          const name = label(code)
          const value = f.attributes?.values[code] ?? ''
          return choices.length ? (
            <select
              key={code}
              className={selectClass}
              value={value}
              aria-label={name}
              onChange={(e) => update(code, e.target.value)}
            >
              <option value="">{name}</option>
              {choices.map((item) => (
                <option key={item.code} value={item.code}>
                  {item.label}
                </option>
              ))}
            </select>
          ) : (
            <Input
              className="w-36"
              key={code}
              aria-label={name}
              placeholder={name}
              value={value}
              maxLength={max_text}
              onChange={(e) => update(code, e.target.value)}
            />
          )
        })}
        {f.attributes && v && f.attributes.revision !== v.classification_revision && (
          <div role="alert">
            {specialty('newer', { old: f.attributes.revision, current: v.classification_revision })}
            <Button type="button" variant="outline" onClick={() => set({ attributes: null })}>
              {t('clearAttributes')}
            </Button>
          </div>
        )}
        <label className="inline-flex items-center gap-1">
          <input
            type="checkbox"
            checked={f.unconfirmed}
            onChange={(event) => set({ unconfirmed: event.target.checked })}
          />
          {t('filterUnconfirmed')}
        </label>
        {category && (
          <Button type="button" size="sm" variant="outline" onClick={clearCategory}>
            {t('remove')} · {tc.has(category) ? tc(category) : category}
          </Button>
        )}
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={() => {
            set(EMPTY_FILTERS)
            if (category) clearCategory()
          }}
        >
          {t('clear')}
        </Button>
      </div>
      <details>
        <summary className="cursor-pointer text-sm break-words">
          {t('advanced')}
          {advanced && ' · ' + advanced}
        </summary>
        <div className="flex flex-wrap gap-2 pt-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={(e) => industry.open(e.currentTarget)}
          >
            {form('industry')}
          </Button>
          {select('topic', form('topics'), v?.topics ?? {})}
          {select('dataFormat', t('format'), v?.formats ?? {})}
          {select(
            'basis',
            t('source'),
            Object.fromEntries(
              Object.entries(counts ?? {}).map(([code, n]) => [code, basis(code) + ' (' + n + ')']),
            ),
          )}
          {select('shownTo', t('filterShown'), {
            ...Object.fromEntries(DISPLAY_APPS.map((app) => ['app:' + app, app])),
            market: t('use.market'),
            none: t('shownNowhere'),
          })}
        </div>
      </details>
    </section>
  )
}
