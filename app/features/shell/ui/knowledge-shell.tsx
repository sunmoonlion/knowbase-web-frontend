'use client'

import { useTranslations } from 'next-intl'
import { useRef, useState, type ReactNode } from 'react'

import { HallLauncher, type OpenHall } from '@/components/platform/hall-link'
import { AccountMenu } from '@/components/platform/account-menu'
import { LogoutButton } from '@/components/auth/logout-button'
import { Link, usePathname } from '@/i18n/navigation'

import { methodLink } from '@/lib/library-location'
import type { MethodKind } from '@/contracts/library'

const NAV = [
  { href: '/subscriptions', key: 'subscriptions' },
  { href: '/contributions', key: 'contributions' },
  { href: '/consents', key: 'consents' },
  { href: '/settings', key: 'settings' },
] as const

export function KnowledgeShell({
  csrfToken,
  locale,
  children,
  search,
  activeAsset,
  onSwitch,
}: {
  csrfToken: string
  locale: string
  children: ReactNode
  search?: ReactNode
  activeAsset?: MethodKind | 'knowledge'
  onSwitch?: () => void
}): React.JSX.Element {
  const hall = useRef<OpenHall>(null)
  const t = useTranslations('shell')
  const assets = useTranslations('library.methods')
  const tAuth = useTranslations('auth')
  const pathname = usePathname()
  const [open, setOpen] = useState(false)
  const toggle = useRef<HTMLButtonElement>(null)
  const style =
    'hover:bg-muted aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground flex min-h-11 items-center rounded-lg px-3 text-sm font-medium'
  return (
    <div
      className="bg-background flex min-h-dvh flex-col"
      data-route-class="authenticated-workspace"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open) {
          setOpen(false)
          toggle.current?.focus()
        }
      }}
    >
      <div
        className="bg-background sticky top-0 z-20"
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false)
        }}
      >
        <header
          onFocus={(event) => {
            if (event.target !== toggle.current && !event.target.closest('#knowledge-nav'))
              setOpen(false)
          }}
          className="flex min-h-14 flex-wrap items-center gap-2 border-b px-3 py-2"
        >
          <button
            type="button"
            className="min-h-11 rounded border px-2 text-sm lg:hidden"
            ref={toggle}
            aria-controls="knowledge-nav"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            {t('menu')}
          </button>
          <div
            id="knowledge-nav"
            className={
              (open ? 'block ' : 'hidden ') +
              'bg-background absolute start-0 top-full max-h-[60dvh] w-full overflow-y-auto border-b p-3 shadow-md lg:block lg:h-[calc(100dvh-4rem)] lg:max-h-none lg:w-48 lg:border-e lg:border-b-0 lg:shadow-none'
            }
          >
            <nav aria-label={assets('assets')} className="space-y-1">
              {(['knowledge', 'tool', 'expert'] as const).map((type) => (
                <Link
                  key={type}
                  className={style}
                  href={type === 'knowledge' ? '/library' : methodLink(type)}
                  aria-current={activeAsset === type ? 'page' : undefined}
                  onClick={() => {
                    setOpen(false)
                    onSwitch?.()
                  }}
                >
                  {type === 'knowledge' ? t('nav.library') : assets(type)}
                </Link>
              ))}
            </nav>
            <nav aria-label={t('navigation')} className="mt-3 space-y-1 border-t pt-3">
              {pathname !== '/library' && (
                <Link
                  className={style}
                  aria-current={pathname === '/upload' ? 'page' : undefined}
                  href="/upload"
                >
                  {t('nav.upload')}
                </Link>
              )}
              {NAV.map((item) => (
                <Link
                  key={item.key}
                  href={item.href}
                  className={style}
                  aria-current={pathname === item.href ? 'page' : undefined}
                >
                  {t(`nav.${item.key}`)}
                </Link>
              ))}
            </nav>
          </div>
          <span className="mr-auto font-semibold lg:w-44">{t('brand')}</span>
          {search && (
            <div className="order-last w-full min-w-0 lg:order-none lg:mx-auto lg:w-auto lg:max-w-3xl lg:flex-1">
              {search}
            </div>
          )}
          <AccountMenu hall={hall} csrfToken={csrfToken} locale={locale} />
          <LogoutButton
            csrfToken={csrfToken}
            locale={locale}
            label={tAuth('logout')}
            errorLabel={tAuth('logoutFailed')}
          />
        </header>
      </div>
      <main className="min-w-0 flex-1 lg:ms-48">
        <HallLauncher.Provider value={hall}>{children}</HallLauncher.Provider>
      </main>
    </div>
  )
}
