import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'
import { Suspense } from 'react'

import { LibraryWorkspace } from './workspace'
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
  return (
    <Suspense>
      <LibraryWorkspace csrfToken={session.csrf_token} />
    </Suspense>
  )
}
