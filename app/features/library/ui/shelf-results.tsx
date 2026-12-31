'use client'
import { useTranslations } from 'next-intl'
import type { RefObject } from 'react'
import type { Entry, Vocabulary } from '@/contracts/library'
import { formatBytes, isPeriodic, classOf, parseUse } from '../model/library'
import type { FolderDrag } from './library-folders'

export const rowKey = (entry: Entry) => entry.material.material_id + ':' + entry.version.version_no
export const targetOf = (entry: Entry) => ({
  material_id: entry.material.material_id,
  version_no: entry.version.version_no,
  name: entry.material.name,
})

export function ShelfResults({
  shown,
  current,
  vocabulary,
  dragged,
  selectedIds,
  setChecked,
  onOpen,
  cards,
}: {
  shown: Entry[]
  current: Entry | null
  vocabulary?: Vocabulary
  dragged: RefObject<FolderDrag | null> | null
  selectedIds: string[]
  setChecked: (ids: string[]) => void
  onOpen: (entry: Entry, trigger: HTMLButtonElement) => void
  cards: boolean
}) {
  const t = useTranslations('library.shelf')
  const form = useTranslations('library.form')
  const reading = useTranslations('library.readings')
  const pickedIds = new Set(selectedIds)
  function select(input: HTMLInputElement, ids: string[]): void {
    setChecked(ids)
    // 首次勾选和清空时，上方的操作区与底栏一起改变列表位置。
    requestAnimationFrame(() => input.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }))
  }
  return (
    <table className={cards ? 'block w-full text-sm' : 'w-full text-sm'}>
      <thead
        className={
          cards
            ? 'text-muted-foreground block text-left text-xs [&_th:not(:first-child)]:sr-only'
            : 'text-muted-foreground text-left text-xs'
        }
      >
        <tr>
          <th className="w-6 p-2">
            <input
              type="checkbox"
              className="scroll-mt-44 scroll-mb-32 lg:scroll-mt-24 lg:scroll-mb-16"
              aria-label={t('checkAll')}
              checked={shown.every((row) => pickedIds.has(rowKey(row)))}
              onChange={(event) =>
                select(event.currentTarget, event.target.checked ? shown.map(rowKey) : [])
              }
            />
          </th>
          <th className="p-2">{t('name')}</th>
          <th className="p-2">{t('description')}</th>
          <th className="p-2">{t('status')}</th>
          <th className="p-2">{t('license')}</th>
          <th className="p-2">{t('size')}</th>
          <th className="p-2">{t('shown')}</th>
        </tr>
      </thead>
      <tbody
        className={
          cards ? 'grid grid-cols-[repeat(auto-fit,minmax(min(100%,17rem),1fr))] gap-3' : undefined
        }
      >
        {shown.map((entry) => {
          const d = entry.material.description
          const doc = d.doc_type ?? ''
          const research = classOf(vocabulary, doc) === 'research' ? d.attributes : null
          const period = isPeriodic(vocabulary, doc)
            ? [d.period_start, d.period_end].filter(Boolean).join(' – ')
            : null
          const typeName = d.doc_type
            ? (vocabulary?.doc_types[d.doc_type]?.name ?? d.doc_type)
            : null
          return (
            <tr
              key={rowKey(entry)}
              draggable={!!dragged}
              onDragStart={(event) => {
                if (!dragged) return
                event.dataTransfer.effectAllowed = 'copyMove'
                event.dataTransfer.setData('application/x-library', 'selection')
                dragged.current = {
                  rows: pickedIds.has(rowKey(entry))
                    ? shown.filter((x) => pickedIds.has(rowKey(x))).map(targetOf)
                    : [targetOf(entry)],
                }
              }}
              onDragEnd={() => {
                if (dragged) dragged.current = null
              }}
              className={`${cards ? 'grid grid-cols-[auto_1fr] content-start rounded-lg border p-2 break-words [&_td:nth-child(n+3)]:col-span-2 [&_td:nth-child(n+3)]:py-1' : 'border-t'} ${current && rowKey(entry) === rowKey(current) ? 'bg-muted/60' : ''}`}
            >
              <td className="p-2">
                <input
                  type="checkbox"
                  className="scroll-mt-44 scroll-mb-32 lg:scroll-mt-24 lg:scroll-mb-16"
                  aria-label={entry.material.name}
                  checked={pickedIds.has(rowKey(entry))}
                  onChange={(event) =>
                    select(
                      event.currentTarget,
                      event.target.checked
                        ? [...selectedIds, rowKey(entry)]
                        : selectedIds.filter((x) => x !== rowKey(entry)),
                    )
                  }
                />
              </td>
              <td className="p-2">
                <button
                  type="button"
                  className="text-left font-medium break-all hover:underline"
                  onClick={(event) => onOpen(entry, event.currentTarget)}
                >
                  {entry.material.name}
                </button>{' '}
                <span className="text-xs">v{entry.version.version_no}</span>
                <span className="text-muted-foreground block text-xs">
                  {t.has('basisNames.' + entry.holding.basis)
                    ? t('basisNames.' + entry.holding.basis)
                    : entry.holding.basis}
                  {' · '}
                  {t(`origin.${entry.material.content_origin}`)}
                  {' · '}
                  {t('versionCount', { count: entry.visible_version_count })}
                </span>
                <span className="text-muted-foreground block text-xs">
                  {t('availableForms', {
                    readings: entry.ready_readings
                      .map((kind) => t('readingSeparator') + reading(kind))
                      .join(''),
                  })}
                </span>
              </td>
              <td className="p-2 text-xs [overflow-wrap:anywhere]">
                {[
                  d.subject,
                  typeName,
                  d.disclosed_on &&
                    (research ? form('disclosedOn') : t('disclosure')) + ' ' + d.disclosed_on,
                  period && t('reportPeriod') + ' ' + period,
                  vocabulary?.industries.find((n) => n.code === d.industry)?.label,
                  ...d.service_industries.map(
                    (code) => vocabulary?.industries.find((n) => n.code === code)?.label,
                  ),
                  ...d.specialties.map(
                    (code) => vocabulary?.specialties.find((n) => n.code === code)?.label,
                  ),
                  research?.institution,
                  Array.isArray(research?.analysts) ? research.analysts.join('、') : null,
                  research?.rating,
                  d.data_format,
                ]
                  .filter(Boolean)
                  .join(' · ') || t('noDescription')}
              </td>
              <td className="p-2 text-xs">
                {d.status === 'unconfirmed' ? (
                  <span className="rounded bg-amber-100 px-1 text-amber-900">
                    {t('statusUnconfirmed')}
                  </span>
                ) : (
                  t(`statusName.${d.status}`)
                )}
              </td>
              <td className="p-2 text-xs">{t(`licenseName.${entry.holding.license}`)}</td>
              <td className="p-2 text-xs">{formatBytes(entry.version.size_bytes)}</td>
              <td className="p-2">
                <div className="flex flex-wrap gap-1">
                  {entry.shown.map((use) => (
                    <UseTag key={use} use={use} />
                  ))}
                </div>
              </td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

function UseTag({ use }: { use: string }) {
  const t = useTranslations('library.shelf.use')
  const parsed = parseUse(use)
  const label =
    parsed.kind === 'app'
      ? parsed.app
      : parsed.kind === 'market'
        ? t('market')
        : parsed.kind === 'expert'
          ? parsed.version
            ? t('frozenExpert', { expert: parsed.expert, version: parsed.version })
            : t('expert', { expert: parsed.expert })
          : parsed.use
  return <span className="bg-muted rounded px-1.5 py-0.5 text-[0.7rem]">{label}</span>
}
