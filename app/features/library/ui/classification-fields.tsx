'use client'

import { useState, type ReactNode } from 'react'
import { useTranslations } from 'next-intl'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import type { Vocabulary } from '@/contracts/library'
import { classificationIssue, type Assignment, type SearchGroup } from '../model/library'

type Node = Vocabulary['industries'][number]

function paths(nodes: Node[]) {
  const all = new Map(nodes.map((n) => [n.code, n]))
  const result = new Map<string, string>()
  for (const node of nodes) {
    const path = [node.label]
    const seen = new Set([node.code])
    let parent = node.parent
    while (parent && !seen.has(parent)) {
      const row = all.get(parent)
      if (!row) break
      seen.add(parent)
      path.unshift(row.label)
      parent = row.parent
    }
    result.set(node.code, path.join(' / '))
  }
  return result
}

export function filterNames(groups: SearchGroup[] | null, v?: Vocabulary) {
  if (!groups?.length || !v) return ''
  const labels = new Map([...v.industries, ...v.specialties].map((n) => [n.code, n.label]))
  return groups
    .map((g) =>
      [g.industry, ...g.service_industries, ...g.specialties]
        .filter(Boolean)
        .map((code) => labels.get(code) ?? code)
        .join(' + '),
    )
    .filter(Boolean)
    .join(' / ')
}

const style = 'h-9 w-full min-w-0 rounded-lg border border-input bg-background px-2 text-sm'

export function ClassificationFields({
  vocabulary: v,
  value,
  set,
  pending,
  filter = false,
  unclassified = false,
}: {
  vocabulary: Vocabulary
  value: Assignment
  set: (changes: Partial<Assignment>) => void
  pending?: ReactNode
  filter?: boolean
  unclassified?: boolean
}) {
  const t = useTranslations('library.form')
  const [search, lookup] = useState('')
  const term = search.trim().toLocaleLowerCase()
  const industries = paths(v.industries)
  const topics = paths(v.specialties)
  const issue = classificationIssue(value, v, !filter)
  const services = value.service_industries
  const change = (patch: Partial<Assignment>) =>
    set({
      classification_revision: value.classification_revision ?? v.classification_revision,
      ...patch,
    })
  function picker(field: 'service_industries' | 'specialties') {
    const service = field === 'service_industries'
    const labels = service ? industries : topics
    const selected = value[field]
    const choices = service
      ? v.industries
      : v.specialties.filter((n) => filter || services.includes(n.industry))
    const title = t(service ? 'addService' : 'addTopic')
    return (
      <div className="min-w-0 space-y-1">
        <select
          className={style}
          aria-label={title}
          value=""
          onChange={(e) => {
            change({ [field]: [...selected, e.target.value] })
            lookup('')
          }}
        >
          <option value="" disabled>
            {title}
          </option>
          {choices
            .filter(
              (n) =>
                n.active &&
                !selected.includes(n.code) &&
                labels.get(n.code)?.toLocaleLowerCase().includes(term),
            )
            .map((node) => (
              <option key={node.code} value={node.code}>
                {'industry' in node ? industries.get(String(node.industry)) + ' / ' : ''}
                {labels.get(node.code)}
              </option>
            ))}
        </select>
        <div className="flex flex-wrap gap-1">
          {selected.map((code) => {
            const name = labels.get(code) ?? code
            const parent = !service && v.specialties.find((n) => n.code === code)?.industry
            return (
              <button
                key={code}
                type="button"
                className="min-h-9 max-w-full rounded-lg border px-2 text-left break-words"
                aria-label={t(service ? 'removeService' : 'removeTopic', { name })}
                onClick={() => change({ [field]: selected.filter((x) => x !== code) })}
              >
                {parent && industries.get(parent) + ' / '}
                {name} ×
              </button>
            )
          })}
        </div>
      </div>
    )
  }
  const retired = value.industry && !v.industries.some((n) => n.active && n.code === value.industry)
  return (
    <div className="col-span-full grid w-full min-w-0 grid-cols-[repeat(auto-fit,minmax(min(100%,17rem),1fr))] gap-2 text-sm">
      <label className="min-w-0 space-y-1">
        <span className="font-medium">
          {t('industry')}
          {pending}
        </span>
        <select
          aria-label={t('industry')}
          className={style}
          value={value.industry}
          onChange={(e) => change({ industry: e.target.value })}
        >
          <option value="">{t('notSet')}</option>
          {retired && (
            <option value={value.industry} disabled>
              {industries.get(value.industry) ?? value.industry} · {t('inactive')}
            </option>
          )}
          {v.industries
            .filter((n) => n.active)
            .map((n) => (
              <option key={n.code} value={n.code}>
                {industries.get(n.code)}
              </option>
            ))}
        </select>
      </label>
      {!unclassified && (
        <div className="min-w-0 space-y-1">
          <span className="font-medium">{t('services')}</span>
          <Input
            type="search"
            aria-label={t('findNode')}
            placeholder={t('findNode')}
            value={search}
            onChange={(e) => lookup(e.target.value)}
          />
          {picker('service_industries')}
          {!filter &&
            !services.length &&
            !value.specialties.length &&
            (value.classification_revision === null ? (
              <Button
                type="button"
                variant="outline"
                className="h-auto min-h-8 max-w-full whitespace-normal"
                onClick={() => change({})}
              >
                {t('markEmpty')}
              </Button>
            ) : (
              <p className="text-xs">{t('emptyOnSave')}</p>
            ))}
          {(filter || services.length > 0 || value.specialties.length > 0) && picker('specialties')}
        </div>
      )}
      {issue && (
        <div
          role="alert"
          className="col-span-full space-y-1 rounded-lg border border-amber-500 p-2"
        >
          {issue === 'newer' ? (
            <>
              <p>
                {t('newer', {
                  old: value.classification_revision ?? 0,
                  current: v.classification_revision,
                })}
              </p>
              <Button
                type="button"
                variant="outline"
                onClick={() => set({ classification_revision: v.classification_revision })}
              >
                {t('adopt')}
              </Button>
            </>
          ) : (
            t(issue)
          )}
        </div>
      )}
    </div>
  )
}

export function ClassificationFilters({
  vocabulary: v,
  groups,
  set,
}: {
  vocabulary: Vocabulary
  groups: SearchGroup[] | null
  set: (groups: SearchGroup[] | null) => void
}) {
  const t = useTranslations('library.form')
  const [adding, add] = useState(false)
  const empty: SearchGroup = {
    classification_revision: v.classification_revision,
    industry: '',
    service_industries: [],
    specialties: [],
    descendants: false,
    unclassified: false,
  }
  const rows = groups?.length ? (adding ? [...groups, empty] : groups) : [empty]
  function update(index: number, patch: Partial<SearchGroup> | null) {
    const changes = rows.flatMap((g, i) => (i !== index ? [g] : patch ? [{ ...g, ...patch }] : []))
    const next = changes.filter(
      (g) => g.industry || g.service_industries.length || g.specialties.length || g.unclassified,
    )
    add(false)
    set(next.length ? next : null)
  }
  return (
    <div className="w-full min-w-0 space-y-2 text-sm">
      {groups && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span>{t('groupCount', { number: groups.length })}</span>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              add(false)
              set(null)
            }}
          >
            {t('resetClassification')}
          </Button>
        </div>
      )}
      {rows.map((g, i) => (
        <fieldset className="min-w-0 space-y-2 rounded-lg border p-2" key={i}>
          <legend className="px-1">{t('group', { number: i + 1 })}</legend>
          <ClassificationFields
            vocabulary={v}
            value={g}
            set={(patch) => {
              if (
                g.classification_revision !== v.classification_revision &&
                patch.classification_revision === v.classification_revision
              ) {
                set(
                  groups?.map((row) => ({
                    ...row,
                    classification_revision: v.classification_revision,
                  })) ?? null,
                )
              } else update(i, patch)
            }}
            filter
            unclassified={g.unclassified}
          />
          <div className="flex flex-wrap gap-3">
            {!g.service_industries.length && !g.specialties.length && (
              <label className="flex min-h-9 items-center gap-2">
                <input
                  type="checkbox"
                  checked={g.unclassified}
                  onChange={(e) => update(i, { unclassified: e.target.checked })}
                />
                {t('unclassified')}
              </label>
            )}
            {(g.industry || g.service_industries.length > 0 || g.specialties.length > 0) && (
              <label className="flex min-h-9 items-center gap-2">
                <input
                  type="checkbox"
                  checked={g.descendants}
                  onChange={(e) => update(i, { descendants: e.target.checked })}
                />
                {t('descendants')}
              </label>
            )}
            {groups && (
              <Button type="button" variant="outline" onClick={() => update(i, null)}>
                {t('dropGroup')}
              </Button>
            )}
          </div>
        </fieldset>
      ))}
      {groups &&
        !adding &&
        rows.length < 32 &&
        groups[0].classification_revision === v.classification_revision && (
          <Button type="button" variant="outline" onClick={() => add(true)}>
            {t('another')}
          </Button>
        )}
    </div>
  )
}
