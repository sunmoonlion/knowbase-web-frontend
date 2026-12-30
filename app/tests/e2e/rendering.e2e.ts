import { expect, test } from '@playwright/test'

test('runtime health endpoint is dynamic and non-cacheable', async ({ request }) => {
  const response = await request.get('/healthz')

  expect(response.status()).toBe(200)
  expect(response.headers()['cache-control']).toContain('no-store')
  expect(response.headers()['x-deployment-id']).toBe('arch-v2-r2-web-e2e')
  expect(await response.json()).toMatchObject({
    status: 'ok',
    surface: 'web',
    deployment_id: 'arch-v2-r2-web-e2e',
  })
})

test('public route is rendered and indexable', async ({ page }) => {
  const response = await page.goto('/en')

  expect(response?.status()).toBe(200)
  await expect(
    page.getByRole('heading', {
      name: 'All my data, in one place',
    }),
  ).toBeVisible()
  await expect(page.locator('[data-route-class="public-content"]')).toBeVisible()
  await expect(page.locator('meta[name="robots"]')).toHaveCount(0)
})

test('anonymous workspace request is redirected by the SSR authorization boundary', async ({
  page,
}) => {
  // Stop at the provider entry: this test covers the real SSR redirect chain,
  // without depending on an external identity provider or its login state.
  await page.route('**/api/auth/web/login?**', (route) =>
    route.fulfill({ contentType: 'text/plain', body: 'SSO authorization started' }),
  )
  await page.goto('/en/dashboard')

  await expect(page).toHaveURL(/\/api\/auth\/web\/login\?return_to=%2Fen%2Flibrary$/)
  await expect(page.getByText('SSO authorization started')).toBeVisible()
  await expect(page.locator('[data-route-class="login"]')).toHaveCount(0)
})

test('workspace route renders only after the paired backend validates its opaque session', async ({
  context,
  page,
}) => {
  await context.addCookies([
    {
      name: 'sunmoonai_knowbase_web_sid',
      value: 'e2e-session',
      domain: '127.0.0.1',
      path: '/',
      httpOnly: true,
      sameSite: 'Lax',
    },
  ])
  const response = await page.goto('/en/dashboard')

  expect(response?.status()).toBe(200)
  expect(response?.headers()['cache-control']).toContain('no-store')
  await expect(page.locator('[data-route-class="authenticated-workspace"]')).toBeVisible()
  await expect(page).toHaveURL(/\/en\/library$/)
  await expect(
    page.getByRole('heading', { name: 'My knowledge library', exact: true }),
  ).toBeVisible()
  const menu = page.getByRole('button', { name: 'Account menu' })
  await expect(menu).toHaveAccessibleDescription('1 unread reminder')
  await expect(page.getByRole('button', { name: 'Preferences unavailable. Retry' })).toBeVisible()
  if (await page.evaluate(() => navigator.maxTouchPoints > 0)) await menu.tap()
  else await menu.click()
  await expect(page.getByRole('dialog')).toContainText('Paired E2E User')
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/)
})

test('removed sample runs and intermediate links have no handler', async ({ request }) => {
  const id = '00000000-0000-5000-8000-000000000001'
  for (const route of [
    'runs/' + id,
    'runs/' + id + '/events',
    'runs/' + id + '/actions',
    'reference/sources/' + id,
    'retrieved-sources/' + id,
  ]) {
    const result = await request.fetch('/api/web/v1/' + route, {
      method: route.endsWith('actions') ? 'POST' : 'GET',
      headers: { cookie: 'sunmoonai_knowbase_web_sid=e2e-session' },
      maxRedirects: 0,
    })
    expect(result.status()).toBe(404)
  }
})

test('unknown route renders a not-found boundary', async ({ page }) => {
  const response = await page.goto('/en/route-that-does-not-exist')

  expect(response?.status()).toBe(404)
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible()
})

test('sitemap uses the runtime application origin', async ({ request, baseURL }) => {
  const response = await request.get('/sitemap.xml')

  expect(response.status()).toBe(200)
  expect(await response.text()).toContain(`${baseURL}/en`)
})
