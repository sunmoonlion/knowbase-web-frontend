import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'
import { Suspense } from 'react'

import { SubscriptionOrders } from '@/features/library'
import { KnowledgeShell } from '@/features/shell'
import { requireBrowserSession } from '@/lib/server/auth-session'

export const dynamic = 'force-dynamic'
export const revalidate = 0

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('subscriptions')
  return { title: t('title'), robots: { index: false, follow: false } }
}

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const [{ locale }, query] = await Promise.all([params, searchParams])
  const next = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) {
    if (!['subscription', 'revision'].includes(key)) continue
    for (const v of Array.isArray(value) ? value : [value]) if (v !== undefined) next.append(key, v)
  }
  const tail = next.toString()
  const session = await requireBrowserSession(
    locale,
    `/${locale}/subscriptions${tail ? `?${tail}` : ''}`,
  )
  return (
    <KnowledgeShell csrfToken={session.csrf_token} locale={locale}>
      <div className="mx-auto w-full max-w-3xl px-6 py-8">
        <Suspense>
          <SubscriptionOrders owner={session.user.actor_id} locale={locale} />
        </Suspense>
      </div>
    </KnowledgeShell>
  )
}
