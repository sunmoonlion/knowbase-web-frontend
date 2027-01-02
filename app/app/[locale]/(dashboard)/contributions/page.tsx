import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'
import { Suspense } from 'react'

import { Contributions } from '@/features/library'
import { KnowledgeShell } from '@/features/shell'
import { pagePath, type PageLocation } from '@/lib/auth/next-path'
import { requireBrowserSession } from '@/lib/server/auth-session'

export const dynamic = 'force-dynamic'
export const revalidate = 0

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('pages.contributions')
  return { title: t('title'), robots: { index: false, follow: false } }
}

export default async function Page({
  params,
  searchParams,
}: PageLocation): Promise<React.JSX.Element> {
  const [{ locale }, query] = await Promise.all([params, searchParams])
  const session = await requireBrowserSession(locale, pagePath(locale, 'contributions', query))
  const t = await getTranslations('pages.contributions')
  return (
    <KnowledgeShell csrfToken={session.csrf_token} locale={locale}>
      <div className="mx-auto w-full max-w-5xl px-4 py-8">
        <h1 className="text-xl font-semibold tracking-tight">{t('title')}</h1>
        <p className="text-muted-foreground mt-1 mb-6 text-sm">{t('lead')}</p>
        <Suspense>
          <Contributions actor={session.user.actor_id} csrfToken={session.csrf_token} />
        </Suspense>
      </div>
    </KnowledgeShell>
  )
}
