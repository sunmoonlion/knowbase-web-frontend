'use client'
import type { ReactNode } from 'react'
import { useTranslations } from 'next-intl'
import { SpecialtyPicker } from '@/components/common/specialty-picker'
import { nodePaths, type Assignment, type SpecialtyVocabulary } from '@/contracts/specialty'

export function ClassificationFields({
  vocabulary: v,
  value,
  set,
  pending,
  filter = false,
  unclassified = false,
}: {
  vocabulary: SpecialtyVocabulary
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
