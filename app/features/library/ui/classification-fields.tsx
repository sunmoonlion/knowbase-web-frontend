'use client'
import { useState, type ReactNode } from 'react'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import { SpecialtyPicker } from '@/components/common/specialty-picker'
import { nodePaths, type Assignment } from '@/contracts/specialty'
import type { Vocabulary } from '@/contracts/library'
import type { SearchGroup } from '../model/library'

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
  const industries = nodePaths(v)
  const style = 'h-11 w-full min-w-0 rounded-lg border border-input bg-background px-2 text-sm'
  const change = (patch: Partial<Assignment>) =>
    set({
      classification_revision: value.classification_revision ?? v.classification_revision,
      ...patch,
    })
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
      <SpecialtyPicker
        vocabulary={v}
        value={value}
        set={set}
        filter={filter}
        unclassified={unclassified}
      />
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
