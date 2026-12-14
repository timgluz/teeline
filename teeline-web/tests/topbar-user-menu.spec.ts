import { expect, test } from '@playwright/test'

const user = { id: 'u1', displayName: 'Quirky Quokka', createdAt: 1 }

test.describe('topbar user menu', () => {
  test('shows only a Log in button when there is no session', async ({
    page,
  }) => {
    await page.route(/\/api\/auth\/me$/, (route) =>
      route.fulfill({
        status: 401,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'Unauthorized' }),
      }),
    )
    await page.goto('/tsp/')
    const nav = page.getByRole('navigation', { name: 'Site navigation' })
    const login = nav.getByRole('link', { name: 'Log in' })
    await expect(login).toBeVisible()
    await expect(login).toHaveAttribute('href', '/profile/')
    await expect(nav.locator('#topbar-user-toggle')).toHaveCount(0)
  })

  test('shows a user menu with profile, API keys and sign out when signed in', async ({
    page,
  }) => {
    await page.route(/\/api\/auth\/me$/, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ user }),
      }),
    )
    await page.goto('/tsp/')
    const nav = page.getByRole('navigation', { name: 'Site navigation' })
    const trigger = nav.getByRole('button', { name: 'Quirky Quokka' })
    await expect(trigger).toBeVisible()
    await expect(trigger).toHaveAttribute('aria-expanded', 'false')

    await trigger.click()
    await expect(trigger).toHaveAttribute('aria-expanded', 'true')
    const menu = page.getByRole('menu')
    await expect(menu).toBeVisible()
    await expect(
      menu.getByRole('menuitem', { name: 'Profile' }),
    ).toHaveAttribute('href', '/profile/')
    await expect(
      menu.getByRole('menuitem', { name: 'Uploads' }),
    ).toHaveAttribute('href', '/uploads/')
    await expect(
      menu.getByRole('menuitem', { name: 'API keys' }),
    ).toHaveAttribute('href', '/api-key/')
    await expect(menu.getByRole('menuitem', { name: 'Sign out' })).toBeVisible()

    await page.keyboard.press('Escape')
    await expect(menu).toBeHidden()
    await expect(trigger).toBeFocused()

    await trigger.click()
    await page.getByRole('heading', { level: 1 }).click()
    await expect(menu).toBeHidden()
  })

  test('signs out from the menu and returns to the Log in button', async ({
    page,
  }) => {
    let signedIn = true
    await page.route(/\/api\/auth\/me$/, (route) =>
      route.fulfill(
        signedIn
          ? {
              status: 200,
              contentType: 'application/json',
              body: JSON.stringify({ user }),
            }
          : {
              status: 401,
              contentType: 'application/json',
              body: JSON.stringify({ error: 'Unauthorized' }),
            },
      ),
    )
    await page.route(/\/api\/auth\/logout$/, (route) => {
      signedIn = false
      return route.fulfill({ status: 204 })
    })
    await page.goto('/tsp/')
    const nav = page.getByRole('navigation', { name: 'Site navigation' })
    await nav.getByRole('button', { name: 'Quirky Quokka' }).click()
    await page.getByRole('menuitem', { name: 'Sign out' }).click()
    await expect(nav.getByRole('link', { name: 'Log in' })).toBeVisible()
  })

  test('keeps the auth entry usable in the mobile menu', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.route(/\/api\/auth\/me$/, (route) =>
      route.fulfill({
        status: 401,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'Unauthorized' }),
      }),
    )
    await page.goto('/tsp/')
    await page.getByRole('button', { name: 'Toggle menu' }).click()
    await expect(
      page
        .getByRole('navigation', { name: 'Site navigation' })
        .getByRole('link', { name: 'Log in' }),
    ).toBeVisible()
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    )
    expect(overflow).toBe(false)
  })
})
