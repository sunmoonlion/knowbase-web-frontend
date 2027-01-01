'use client'
import { useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import { ChoicePanel, useCompactPicker } from '@/components/common/specialty-picker'
import { classificationIssue, nodePaths, type SpecialtyVocabulary } from '@/contracts/specialty'
import { useBranches, useVocabulary } from '../api/library'
import type { SearchGroup } from '@/contracts/specialty'
import { SpecialtyFilters } from '@/components/common/specialty-filters'
import { ClassificationFields } from './classification-fields'

type Groups = SearchGroup[] | null
function IndustryTree({
  v,
  services,
  choose,
}: {
  v: SpecialtyVocabulary
  services: Record<string, string[]>
  choose: (groups: Groups) => void
}) {
  const t = useTranslations('library.directory')
  const [expanded, expand] = useState<string[]>([])
  const [term, search] = useState('')
  const labels = nodePaths(v)
  const nodes = [...v.industries.map((n) => ({ ...n, industry: null })), ...v.specialties]
  const parents = new Map(nodes.map((n) => [n.code, n.parent ?? n.industry]))
  const visible = new Set<string>()
  const toggle = (code: string) =>
    expand(expanded.includes(code) ? expanded.filter((c) => c !== code) : [...expanded, code])
  for (const code of [...Object.keys(services), ...Object.values(services).flat()]) {
    if (!labels.get(code)?.toLocaleLowerCase().includes(term.trim().toLocaleLowerCase())) continue
    let current: string | null | undefined = code
    while (current && !visible.has(current)) {
      visible.add(current)
      current = parents.get(current)
    }
  }
  function branch(parent: string | null) {
    return nodes
      .filter((n) => n.active && visible.has(n.code) && parents.get(n.code) === parent)
      .map((n) => {
        const name = labels.get(n.code)!
        const children = nodes.some((c) => visible.has(c.code) && parents.get(c.code) === n.code)
        const open = !!term.trim() || expanded.includes(n.code)
        return (
          <li key={n.code} className="min-w-0">
            <div className="flex min-w-0 items-center gap-1">
              {children && (
                <button
                  type="button"
                  className="size-11 shrink-0 rounded border"
                  disabled={!!term.trim()}
                  aria-label={t(open ? 'collapse' : 'expand', { path: name })}
                  aria-expanded={open}
                  onClick={() => toggle(n.code)}
                >
                  {open ? '−' : '+'}
                </button>
              )}
              <button
                type="button"
                aria-label={name}
                className="min-h-11 min-w-0 rounded px-2 text-left wrap-anywhere hover:underline"
                onClick={() =>
                  choose([
                    {
                      industry: '',
                      classification_revision: v.classification_revision,
                      service_industries: [n.industry ?? n.code],
                      specialties: n.industry ? [n.code] : [],
                      descendants: true,
                      unclassified: false,
                    },
                  ])
                }
              >
                {n.label}
              </button>
            </div>
            {open && children && <ul className="ml-2 border-l pl-2">{branch(n.code)}</ul>}
          </li>
        )
      })
  }
  const picker = useTranslations('specialty')
  return (
    <nav className="space-y-2" aria-label={t('tree')}>
      <input
        type="search"
        className="h-11 w-full rounded border px-2"
        aria-label={picker('findNode')}
        placeholder={picker('findNode')}
        value={term}
        onChange={(e) => search(e.target.value)}
      />
      <p>{t('scope')}</p>
      {visible.size ? <ul>{branch(null)}</ul> : <p>{t('empty')}</p>}
    </nav>
  )
}

export type ResearchFilter = { summary: string; open: (from: HTMLButtonElement) => void }

export function useAssetFilters(groups: Groups, set: (value: Groups, browse: boolean) => void) {
  const button = useRef<HTMLButtonElement>(null)
  const origin = useRef<HTMLButtonElement>(null)
  const library = useTranslations('library.form')
  const t = useTranslations('library.directory')
  const form = useTranslations('specialty')
  const [mode, show] = useState<'tree' | 'filter'>()
  const [draft, edit] = useState<Groups>(null)
  const mobile = useCompactPicker()
  const vocabulary = useVocabulary(!!mode || !!groups)
  const branches = useBranches(mode === 'tree')
  const v = vocabulary.data
  const labels = v && nodePaths(v)
  const pending = vocabulary.isFetching || (mode === 'tree' && branches.isFetching)
  const changed =
    vocabulary.isError ||
    !v ||
    (mode === 'tree' && (branches.isError || branches.data?.revision !== v.classification_revision))
  const invalid = !!v && draft?.some((row) => classificationIssue(row, v, false))
  function close() {
    show(undefined)
    origin.current?.focus()
    origin.current = null
  }
  function open(from: HTMLButtonElement) {
    edit(groups)
    origin.current = from
    show('filter')
    button.current?.focus()
  }
  function apply(next: Groups) {
    close()
    set(next, mode === 'tree')
  }
  const industries = new Set(groups?.map((g) => g.industry).filter(Boolean))
  const summary = Array.from(industries, (code) => labels?.get(code) ?? code).join(
    ' ' + t('any') + ' ',
  )
  const clear = (
    <Button type="button" variant="outline" onClick={() => apply(null)}>
      {form('resetClassification')}
    </Button>
  )
  const toolbar = (
    <section className="mb-3 min-w-0 space-y-2 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          ref={button}
          aria-expanded={mode === 'filter'}
          onClick={(e) => (mode === 'filter' ? close() : open(e.currentTarget))}
        >
          {t('filter')}
        </Button>
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          aria-expanded={mode === 'tree'}
          onClick={() => show(mode === 'tree' ? undefined : 'tree')}
        >
          {t('open')}
        </Button>
        {groups && mode !== 'filter' && clear}
      </div>
      {groups && mode !== 'filter' && (
        <p className="wrap-anywhere">
          {groups
            .map((g) =>
              [
                g.industry &&
                  library('priorValue', {
                    field: library('industry'),
                    value: labels?.get(g.industry) ?? g.industry,
                  }),
                ...[...g.service_industries, ...g.specialties].map(
                  (code) => labels?.get(code) ?? code,
                ),
                g.unclassified && form('unclassified'),
                g.descendants && form('descendants'),
              ]
                .filter(Boolean)
                .join(' + '),
            )
            .join(' ' + t('any') + ' ')}
        </p>
      )}
      {mode && (
        <ChoicePanel
          mobile={mobile}
          title={t(mode === 'tree' ? 'tree' : 'filter')}
          count={
            draft?.reduce(
              (n, g) =>
                n +
                Number(!!g.industry) +
                g.service_industries.length +
                g.specialties.length +
                Number(g.unclassified),
              0,
            ) ?? 0
          }
          invalid={invalid || pending || changed}
          apply={mode === 'filter' ? () => apply(draft) : undefined}
          cancel={close}
        >
          {pending ? (
            <p role="status">{t('loading')}</p>
          ) : changed ? (
            <div role="alert">
              <p>{t('unavailable')}</p>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  void vocabulary.refetch()
                  if (mode === 'tree') void branches.refetch()
                }}
              >
                {t('refresh')}
              </Button>
            </div>
          ) : mode === 'tree' ? (
            <IndustryTree v={v} services={branches.data!.services} choose={apply} />
          ) : (
            <>
              <p>{t('hint')}</p>
              <SpecialtyFilters
                fields={ClassificationFields}
                vocabulary={v}
                groups={draft}
                set={edit}
              />
            </>
          )}
        </ChoicePanel>
      )}
    </section>
  )
  return { toolbar, industry: { summary, open } }
}
