'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ClassificationFilters, filterNames } from './classification-fields'
import type { Vocabulary } from '@/contracts/library'
import { DISPLAY_APPS, EMPTY_FILTERS, isPeriodic, type Filters } from '../model/library'

const selectClass = 'h-8 max-w-full rounded-lg border border-input bg-transparent px-2 text-sm'
type Options = Record<string, string>

export function ShelfFilters({
  byType,
  filters: f,
  set,
  vocabulary: v,
  years,
  counts,
  category,
  clearCategory,
}: {
  byType: boolean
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
  const tc = useTranslations('library.categories')
  const classes = Object.entries(v?.doc_classes ?? {})
  const types = Object.entries(v?.doc_types ?? {}).filter(([, type]) => type.class === f.docClass)
  const basis = (code: string) => (t.has('basisNames.' + code) ? t('basisNames.' + code) : code)
  const [proposal, setProposal] = useState<{
    name: string
    patch: Partial<Filters>
    removed: string[]
  } | null>(null)
  const researchClass = v?.research.applies_to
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
    if (docClass !== researchClass)
      for (const key of ['institution', 'analyst', 'rating'] as const) {
        if (!f[key]) continue
        removed.push(
          form('priorValue', { field: form(key === 'analyst' ? 'analysts' : key), value: f[key] }),
        )
        patch[key] = ''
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
    f.basis && basis(f.basis),
    v?.topics[f.topic] ?? f.topic,
    f.classification ? filterNames(f.classification, v) || form('unclassified') : '',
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
    field: keyof Omit<Filters, 'unconfirmed' | 'classification'>,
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
        {f.docClass === researchClass &&
          (['institution', 'analyst', 'rating'] as const).map((key) => {
            const label = form(key === 'analyst' ? 'analysts' : key)
            return (
              <Input
                className="w-36"
                key={key}
                aria-label={label}
                placeholder={label}
                value={f[key]}
                maxLength={v?.research.max_text}
                onChange={(event) => set({ [key]: event.target.value })}
              />
            )
          })}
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
          {select('topic', form('topics'), v?.topics ?? {})}
          {v && (
            <ClassificationFilters
              vocabulary={v}
              groups={f.classification}
              set={(classification) => set({ classification })}
            />
          )}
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
