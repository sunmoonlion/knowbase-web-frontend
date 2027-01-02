import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'
import { z } from 'zod'
import { SupplyResult } from '@/features/library'
import { KnowledgeShell } from '@/features/shell'
import { requireBrowserSession } from '@/lib/server/auth-session'

export const dynamic = 'force-dynamic'
export const revalidate = 0

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('supply')
  return { title: t('title'), robots: { index: false, follow: false } }
}

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; event: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}): Promise<React.JSX.Element> {
  const [{ locale, event }, query] = await Promise.all([params, searchParams])
  const selected = z.uuid().safeParse(query.line).data
  const valid =
    !Object.keys(query).length ||
    (Object.keys(query).length === 1 && selected && selected !== event)
  const ref = valid ? z.uuid().safeParse(event).data : undefined
  const session = await requireBrowserSession(
    locale,
    '/' + locale + '/supply/' + (ref ?? 'invalid') + (ref && selected ? '?line=' + selected : ''),
  )
  return (
    <KnowledgeShell csrfToken={session.csrf_token} locale={locale}>
      <SupplyResult owner={session.user.actor_id} event={ref} selected={selected} />
    </KnowledgeShell>
  )
}
