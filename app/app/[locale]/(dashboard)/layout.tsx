import { OwnerBoundary } from '@/components/platform/owner-boundary'
import { PlatformPreferences } from '@/components/platform/platform-preferences'
import { getBrowserSession } from '@/lib/server/auth-session'

export default async function DashboardLayout({
  children,
  params,
}: {
  children: React.ReactNode
  params: Promise<{ locale: string }>
}) {
  const { locale } = await params
  const session = await getBrowserSession()
  if (!session) return children
  return (
    <OwnerBoundary actor={session.user.actor_id} locale={locale}>
      <PlatformPreferences actor={session.user.actor_id} locale={locale} />
      {children}
    </OwnerBoundary>
  )
}
