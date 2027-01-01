import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import LoginPage from '@/app/[locale]/(auth)/login/page'
import { getBrowserSession } from '@/lib/server/auth-session'
import { redirect } from 'next/navigation'

vi.mock('@/components/auth/switch-account', () => ({
  SwitchAccount: () => <button>switch-account</button>,
}))
vi.mock('@/lib/server/auth-session', () => ({ getBrowserSession: vi.fn() }))
vi.mock('next-intl/server', () => ({ getTranslations: async () => (key: string) => key }))
vi.mock('next/navigation', () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`redirect:${url}`)
  }),
}))

function login(query: Record<string, string> = {}, locale = 'zh-CN') {
  return LoginPage({ params: Promise.resolve({ locale }), searchParams: Promise.resolve(query) })
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(getBrowserSession).mockResolvedValue(null)
})

describe('automatic web SSO entry', () => {
  it.each(['zh-CN', 'en'])(
    'starts authentication without rendering a local form (%s)',
    async (locale) => {
      const target = `/${locale}/library?material=m-1&version_no=2`
      await expect(login({ next: target }, locale)).rejects.toThrow(
        `redirect:/api/auth/web/login?return_to=${encodeURIComponent(target)}`,
      )
    },
  )

  it('uses the personal library when no destination was provided', async () => {
    await expect(login()).rejects.toThrow(
      'redirect:/api/auth/web/login?return_to=%2Fzh-CN%2Flibrary',
    )
  })

  it.each(['https://other.test/path', '//other.test/path', '/zh-CN/login', '/en/dashboard'])(
    'rejects unsafe or recursive destinations: %s',
    async (next) => {
      await expect(login({ next })).rejects.toThrow(
        'redirect:/api/auth/web/login?return_to=%2Fzh-CN%2Flibrary',
      )
    },
  )

  it('returns an existing local session directly to the requested page', async () => {
    vi.mocked(getBrowserSession).mockResolvedValue(
      {} as NonNullable<Awaited<ReturnType<typeof getBrowserSession>>>,
    )
    await expect(login({ next: '/zh-CN/subscriptions' })).rejects.toThrow(
      'redirect:/zh-CN/subscriptions',
    )
    expect(redirect).toHaveBeenCalledTimes(1)
  })

  it('shows callback errors and a manual retry instead of automatically looping', async () => {
    render(await login({ error: 'auth_failed', reason: 'provider_unavailable' }))
    expect(redirect).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent('errorIdentityUnavailable')
    expect(screen.getByRole('link', { name: 'login' })).toHaveAttribute(
      'href',
      '/api/auth/web/login?return_to=%2Fzh-CN%2Flibrary',
    )
  })

  it.each(['1', 'true'])('preserves the registration confirmation (%s)', async (registered) => {
    render(await login({ registered }))
    expect(redirect).not.toHaveBeenCalled()
    expect(screen.getByRole('status')).toHaveTextContent('signupSuccessHint')
  })

  it('does not retry authentication when the session backend is unavailable', async () => {
    vi.mocked(getBrowserSession).mockRejectedValue(new Error('backend_unavailable'))
    await expect(login()).rejects.toThrow('backend_unavailable')
    expect(redirect).not.toHaveBeenCalled()
  })
})

it.each([
  ['organization_not_allowed', 'errorAccountOrganization'],
  ['oidc_transaction_invalid', 'errorLoginTransaction'],
  ['token_invalid', 'errorIdentityRejected'],
  ['login_required', 'errorLoginRequired'],
  ['authorization_denied', 'errorOAuthGeneric'],
  ['unexpected', 'errorAuthFailed'],
])('shows the actual callback failure (%s)', async (reason, expected) => {
  render(await login({ error: 'auth_failed', reason }))
  expect(screen.getByRole('alert')).toHaveTextContent(expected)
  expect(redirect).not.toHaveBeenCalled()
})

it.each([
  [
    '/zh-CN/library?category=uploaded&material=m-1&version_no=3&search=private&next=outside',
    '/zh-CN/library?category=uploaded&material=m-1&version_no=3',
  ],
  ['/zh-CN/library?material=m-1&version_no=1&version_no=2', '/zh-CN/library'],
  [
    '/zh-CN/library?method_kind=expert&method_holding=4bdb21a3-b4df-448e-a782-926310765030',
    '/zh-CN/library?method_kind=expert&method_holding=4bdb21a3-b4df-448e-a782-926310765030',
  ],
  [
    '/zh-CN/library?method_kind=expert&method_holding=4bdb21a3-b4df-448e-a782-926310765030&material=x',
    '/zh-CN/library',
  ],
  [
    '/zh-CN/library?method_kind=expert&method_holding=4bdb21a3-b4df-448e-a782-926310765030&method_kind=tool',
    '/zh-CN/library',
  ],
  ['/zh-CN/library?method_kind=tool&method_holding=bad', '/zh-CN/library'],
  ['/zh-CN/library?method_kind=not_a_kind', '/zh-CN/library'],
  ['/zh-CN/library?displayOperation=private', '/zh-CN/library'],
  [
    '/zh-CN/library?folder=unfiled&folderOperation=4bdb21a3-b4df-448e-a782-926310765030',
    '/zh-CN/library?folder=unfiled&folderOperation=4bdb21a3-b4df-448e-a782-926310765030',
  ],
  ['/zh-CN/library?method_kind=tool&folder=unfiled', '/zh-CN/library'],
  ['/zh-CN/library?markOperation=x', '/zh-CN/library'],
  [
    '/zh-CN/library?markOperation=4bdb21a3-b4df-448e-a782-926310765030',
    '/zh-CN/library?markOperation=4bdb21a3-b4df-448e-a782-926310765030',
  ],
  ['/zh-CN/library?recycleOperation=x', '/zh-CN/library'],
  [
    '/zh-CN/library?recycleOperation=4bdb21a3-b4df-448e-a782-926310765030',
    '/zh-CN/library?recycleOperation=4bdb21a3-b4df-448e-a782-926310765030',
  ],
  ['/zh-CN/library?favoriteOperation=x', '/zh-CN/library'],
  [
    '/zh-CN/library?favoriteOperation=4bdb21a3-b4df-448e-a782-926310765030',
    '/zh-CN/library?favoriteOperation=4bdb21a3-b4df-448e-a782-926310765030',
  ],
  ['/zh-CN/library?readingOperation=x', '/zh-CN/library'],
  [
    '/zh-CN/library?readingOperation=4bdb21a3-b4df-448e-a782-926310765030',
    '/zh-CN/library?readingOperation=4bdb21a3-b4df-448e-a782-926310765030',
  ],
  ['/zh-CN/library?organization_work=x', '/zh-CN/library'],
  [
    '/zh-CN/library?organization_work=4bdb21a3-b4df-448e-a782-926310765030',
    '/zh-CN/library?organization_work=4bdb21a3-b4df-448e-a782-926310765030',
  ],
  [
    '/zh-CN/library?organization_work=4bdb21a3-b4df-448e-a782-926310765030&material=A',
    '/zh-CN/library',
  ],
  ['/zh-CN/library?descriptionOperation=4bdb21a3-b4df-448e-a782-926310765030', '/zh-CN/library'],
  ['/zh-CN/library?material=m&descriptionOperation=bad', '/zh-CN/library'],
  [
    '/zh-CN/library?material=m&descriptionOperation=4bdb21a3-b4df-448e-a782-926310765030',
    '/zh-CN/library?material=m&descriptionOperation=4bdb21a3-b4df-448e-a782-926310765030',
  ],
  ['/zh-CN/library?organizationOperation=x', '/zh-CN/library'],
  [
    '/zh-CN/library?organizationOperation=4bdb21a3-b4df-448e-a782-926310765030',
    '/zh-CN/library?organizationOperation=4bdb21a3-b4df-448e-a782-926310765030',
  ],
  ['/zh-CN/library?folderOperation=x', '/zh-CN/library'],
  ['/zh-CN/library?folder=private', '/zh-CN/library'],
  ['/zh-CN/upload?folder=58e8c8cb-feba-414c-a959-c3b9639d28ab&from=knowfeed', '/zh-CN/upload'],
  ['/zh-CN/upload?folder=private', '/zh-CN/upload'],
  [
    '/zh-CN/upload?batch=58e8c8cb-feba-414c-a959-c3b9639d28ab&batch=58e8c8cb-feba-414c-a959-c3b9639d28ab',
    '/zh-CN/upload',
  ],
  [
    '/zh-CN/upload?batch=58e8c8cb-feba-414c-a959-c3b9639d28ab&folder=58e8c8cb-feba-414c-a959-c3b9639d28ab',
    '/zh-CN/upload?batch=58e8c8cb-feba-414c-a959-c3b9639d28ab&folder=58e8c8cb-feba-414c-a959-c3b9639d28ab',
  ],
  ['/zh-CN/upload?from=knowbench&ref=one&ref=two', '/zh-CN/upload'],
  ['/zh-CN/upload?from=knowbench&ref=task', '/zh-CN/upload'],
  ['/zh-CN/upload?from=knowbench', '/zh-CN/upload'],
  ['/zh-CN/upload?from=knowfeed&ref=' + 'f'.repeat(64), '/zh-CN/upload'],
  [
    '/zh-CN/upload?from=knowbench&ref=' + 'f'.repeat(64) + '&subject=private&doc_type=law',
    '/zh-CN/upload?from=knowbench&ref=' + 'f'.repeat(64),
  ],
  ['/zh-CN/resume?ref=bad', '/zh-CN/resume'],
  [
    '/zh-CN/library?material=m-1&version_no=2&holding_id=4bdb21a3-b4df-448e-a782-926310765030&from=knowmart',
    '/zh-CN/library?material=m-1&version_no=2&holding_id=4bdb21a3-b4df-448e-a782-926310765030',
  ],
  ['/zh-CN/library?material=m-1&holding_id=4bdb21a3-b4df-448e-a782-926310765030', '/zh-CN/library'],
  ['/zh-CN/library?material=m-1&version_no=2&holding_id=bad', '/zh-CN/library'],
  ['/zh-CN/library?category=purchased&material=m-1&from=knowmart', '/zh-CN/library'],
  ['/zh-CN/library?version_no=4', '/zh-CN/library'],
  ['/zh-CN/library/../login', '/zh-CN/library'],
  [
    '/zh-CN/dashboard?material=m-1&version_no=4&user=other',
    '/zh-CN/library?material=m-1&version_no=4',
  ],
  [
    '/zh-CN/settings?preferenceOperation=4bdb21a3-b4df-448e-a782-926310765030&search=private',
    '/zh-CN/settings?preferenceOperation=4bdb21a3-b4df-448e-a782-926310765030',
  ],
  [
    '/zh-CN/settings?preferenceOperation=4bdb21a3-b4df-448e-a782-926310765030&preferenceOperation=x',
    '/zh-CN/settings',
  ],
  [
    '/zh-CN/consents?view=received&kind=sharing&authorization_id=4bdb21a3-b4df-448e-a782-926310765030&search=a',
    '/zh-CN/consents?view=received&kind=sharing&authorization_id=4bdb21a3-b4df-448e-a782-926310765030',
  ],
  [
    '/zh-CN/consents?shareOperation=4bdb21a3-b4df-448e-a782-926310765030&recipient=private',
    '/zh-CN/consents?shareOperation=4bdb21a3-b4df-448e-a782-926310765030',
  ],
  ['/zh-CN/consents?shareOperation=x', '/zh-CN/consents'],
  [
    '/zh-CN/consents?shareOperation=4bdb21a3-b4df-448e-a782-926310765030&shareOperation=4bdb21a3-b4df-448e-a782-926310765030',
    '/zh-CN/consents',
  ],
  ['/zh-CN/settings?preferenceOperation=x', '/zh-CN/settings'],
  ['/zh-CN/settings?token=secret', '/zh-CN/settings'],
])(
  'limits private return fields before SSO and on an existing session (%s)',
  async (next, expected) => {
    await expect(login({ next })).rejects.toThrow(
      'redirect:/api/auth/web/login?return_to=' + encodeURIComponent(expected),
    )
    expect(redirect).toHaveBeenLastCalledWith(
      '/api/auth/web/login?return_to=' + encodeURIComponent(expected),
    )
    vi.mocked(getBrowserSession).mockResolvedValue(
      {} as NonNullable<Awaited<ReturnType<typeof getBrowserSession>>>,
    )
    await expect(login({ next })).rejects.toThrow('redirect:' + expected)
    expect(redirect).toHaveBeenLastCalledWith(expected)
  },
)
