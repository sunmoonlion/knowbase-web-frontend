import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'
import { Suspense } from 'react'

import { LibraryWorkspace } from '@/features/library'
import { KnowledgeShell } from '@/features/shell'
import { pagePath, type PageLocation } from '@/lib/auth/next-path'
import { requireBrowserSession } from '@/lib/server/auth-session'

export const dynamic = 'force-dynamic'
export const revalidate = 0

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('pages.library')
  return { title: t('title'), robots: { index: false, follow: false } }
}

export default async function Page({ params, searchParams }: PageLocation) {
  const [{ locale }, query] = await Promise.all([params, searchParams])
  const session = await requireBrowserSession(locale, pagePath(locale, 'library', query))
  const t = await getTranslations('pages.library')
  return (
    <KnowledgeShell csrfToken={session.csrf_token} locale={locale}>
      <div className="mx-auto w-full max-w-7xl px-6 py-8">
        <h1 className="text-xl font-semibold tracking-tight">{t('title')}</h1>
        <p className="text-muted-foreground mt-1 mb-6 text-sm">{t('lead')}</p>
        <Suspense>
          <LibraryWorkspace csrfToken={session.csrf_token} />
        </Suspense>
      </div>
    </KnowledgeShell>
  )
}
