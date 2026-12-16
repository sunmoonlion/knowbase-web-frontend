import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'
import { Suspense } from 'react'

import { ConsentsPanel } from '@/features/library'
import { KnowledgeShell } from '@/features/shell'
import { requireBrowserSession } from '@/lib/server/auth-session'

export const dynamic = 'force-dynamic'
export const revalidate = 0

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('pages.consents')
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
  // 保留重复的参数，让授权页在登录后也能识别相互冲突的范围。
  const next = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) {
    for (const v of Array.isArray(value) ? value : [value]) if (v !== undefined) next.append(key, v)
  }
  const tail = next.toString()
  const session = await requireBrowserSession(
    locale,
    `/${locale}/consents${tail ? `?${tail}` : ''}`,
  )
  const t = await getTranslations('pages.consents')
  return (
    <KnowledgeShell csrfToken={session.csrf_token} locale={locale}>
      <div className="mx-auto w-full max-w-3xl px-6 py-8">
        <h1 className="text-xl font-semibold tracking-tight">{t('title')}</h1>
        <p className="text-muted-foreground mt-1 mb-6 text-sm">{t('lead')}</p>
        <Suspense>
          <ConsentsPanel csrfToken={session.csrf_token} />
        </Suspense>
      </div>
    </KnowledgeShell>
  )
}
