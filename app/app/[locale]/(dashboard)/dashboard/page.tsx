import { redirect } from 'next/navigation'
import { pagePath, type PageLocation } from '@/lib/auth/next-path'

// 已发出的书签只定位原资产，所有写操作都在本人资产页重新办理。
export default async function DashboardPage({ params, searchParams }: PageLocation) {
  const [{ locale }, query] = await Promise.all([params, searchParams])
  redirect(pagePath(locale, 'library', query))
}
