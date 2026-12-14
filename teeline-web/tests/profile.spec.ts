import { expect, test } from '@playwright/test'

const ada = { id: 'u1', displayName: 'Ada', createdAt: 1 }

test.describe('profile page', () => {
  test('asks anonymous visitors to sign in with a passkey', async ({
    page,
  }) => {
    await page.route(/\/api\/auth\/me$/, (route) =>
      route.fulfill({
        status: 401,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'Unauthorized' }),
      }),
    )
    await page.goto('/profile/')
    await expect(
      page.getByRole('heading', { name: 'Sign in with a passkey' }),
    ).toBeVisible()
    await expect(
      page.getByRole('button', { name: 'Create a passkey' }),
    ).toBeVisible()
    await expect(
      page.getByRole('button', { name: 'Sign in with passkey' }),
    ).toBeVisible()
  })

  test('lets a signed-in user change their display name', async ({ page }) => {
    let current = ada
    const patches: { method: string; body: unknown }[] = []
    await page.route(/\/api\/auth\/me$/, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ user: current }),
      }),
    )
    await page.route(/\/api\/auth\/profile$/, async (route) => {
      const request = route.request()
      const body = request.postDataJSON() as { displayName?: string }
      patches.push({ method: request.method(), body })
      if (!body.displayName || body.displayName.length > 64) {
        await route.fulfill({
          status: 400,
          contentType: 'application/json',
          body: JSON.stringify({ error: 'Display name is invalid' }),
        })
        return
      }
      current = { ...current, displayName: body.displayName }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ user: current }),
      })
    })

    await page.goto('/profile/')
    const input = page.getByLabel('Display name')
    await expect(input).toHaveValue('Ada')
    await input.fill('Quirky Quokka')
    await page.getByRole('button', { name: 'Save display name' }).click()
    await expect(page.getByRole('status')).toContainText(
      'Display name updated.',
    )
    await expect(
      page.getByText('Shown on your uploaded tours as'),
    ).toContainText('Quirky Quokka')
    await expect(
      page
        .getByRole('navigation', { name: 'Site navigation' })
        .getByRole('button', { name: 'Quirky Quokka' }),
    ).toBeVisible()
    expect(patches).toEqual([
      { method: 'PATCH', body: { displayName: 'Quirky Quokka' } },
    ])
  })

  test('shows a server validation error without losing the input', async ({
    page,
  }) => {
    await page.route(/\/api\/auth\/me$/, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ user: ada }),
      }),
    )
    await page.route(/\/api\/auth\/profile$/, (route) =>
      route.fulfill({
        status: 400,
        contentType: 'application/json',
        body: JSON.stringify({
          error:
            'Display name must be a single line without control characters',
        }),
      }),
    )
    await page.goto('/profile/')
    const input = page.getByLabel('Display name')
    await input.fill('Still Here')
    await page.getByRole('button', { name: 'Save display name' }).click()
    await expect(page.getByRole('alert')).toContainText(
      'Display name must be a single line',
    )
    await expect(input).toHaveValue('Still Here')
  })
})
