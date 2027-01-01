'use client'

import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import { Link } from '@/i18n/navigation'
import type { MethodKind } from '@/contracts/library'
import { useEntries, useMethods } from '../api/library'
import { paths } from '../model/library'
import { methodLink } from '@/lib/library-location'

type Group = MethodKind | 'knowledge'
type Result = { key: string; name: string; href?: string }

export function AssetSearch({
  query,
  open,
  knowledgeFilter,
  methodFilter,
}: {
  query: string
  open: () => void
  knowledgeFilter: string | null
  methodFilter: string | null
}) {
  const knowledge = useEntries({ q: query, limit: '3', classification: knowledgeFilter })
  const tool = useMethods('tool', { query, limit: 3, classification: methodFilter })
  const expert = useMethods('expert', { query, limit: 3, classification: methodFilter })
  const t = useTranslations('library.methods')
  const shelf = useTranslations('library.shelf')
  function group(kind: Group, result: typeof knowledge | typeof tool, items: Result[]) {
    const total = result.data?.total
    return (
      <section
        key={kind}
        className="min-w-0 space-y-3 rounded-xl border p-3 text-sm [overflow-wrap:anywhere]"
      >
        <h2 className="font-semibold">
          {t(kind)}
          {total !== undefined ? ' · ' + total : ''}
        </h2>
        {!!result.data?.classification_pending && !result.isError && (
          <p role="status">
            {kind === 'knowledge'
              ? shelf('incomplete', {
                  count: total ?? 0,
                  pending: result.data.classification_pending,
                })
              : t('pendingTags', { count: result.data.classification_pending })}
          </p>
        )}
        {result.isError ? (
          <div role="alert">
            {t('failedGroup')}{' '}
            <Button variant="outline" onClick={() => void result.refetch()}>
              {t('retry')}
            </Button>
          </div>
        ) : result.isPending ? (
          <p role="status">{t('loading')}</p>
        ) : !total ? (
          !result.data?.classification_pending && <p>{t('none')}</p>
        ) : (
          <>
            <ul>
              {items.map((row) => (
                <li key={row.key}>
                  {row.href ? (
                    <Link
                      href={row.href}
                      onClick={open}
                      className="text-primary inline-block py-2 underline"
                    >
                      {row.name}
                    </Link>
                  ) : (
                    row.name
                  )}
                </li>
              ))}
            </ul>
            <Link
              className="inline-block py-1 font-semibold underline"
              href={kind === 'knowledge' ? paths.library() : methodLink(kind)}
              onClick={open}
            >
              {t('seeAll', { group: t(kind) })}
            </Link>
          </>
        )}
      </section>
    )
  }
  return (
    <div className="grid min-w-0 gap-3 md:grid-cols-3">
      {group(
        'knowledge',
        knowledge,
        (knowledge.data?.items ?? []).map(({ material, version, holding_id }) => ({
          key: material.material_id,
          name: material.name + ' · v' + version.version_no,
          href: paths.library(null, material.material_id, version.version_no, null, holding_id),
        })),
      )}
      {[tool, expert].map((result, i) =>
        group(
          i === 0 ? 'tool' : 'expert',
          result,
          (result.data?.items ?? []).map((item) => ({
            key: item.id,
            name: item.title + ' · v' + item.version + (item.conflict ? ' · ' + t('conflict') : ''),
            href: item.conflict ? undefined : methodLink(item.kind, item.id),
          })),
        ),
      )}
    </div>
  )
}
