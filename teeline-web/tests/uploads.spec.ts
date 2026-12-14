import { expect, test } from '@playwright/test'

const user = { id: 'u1', displayName: 'Quirky Quokka', createdAt: 1 }

interface MockUpload {
  id: string
  problemId: string
  tourCost: number
  description: string | null
  createdAt: number
  hidden: boolean
}

async function openUploadsPage(
  page: import('@playwright/test').Page,
  options: {
    user: typeof user | null
    uploads?: MockUpload[]
  },
) {
  let uploads = [...(options.uploads ?? [])]
  const deletes: string[] = []

  await page.route(/\/api\/auth\/me$/, (route) =>
    route.fulfill(
      options.user
        ? {
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({ user: options.user }),
          }
        : {
            status: 401,
            contentType: 'application/json',
            body: JSON.stringify({ error: 'Unauthorized' }),
          },
    ),
  )
  await page.route(/\/api\/uploads$/, (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ uploads }),
    }),
  )
  await page.route(/\/api\/solutions\/[^/?]+$/, async (route) => {
    const request = route.request()
    if (request.method() !== 'DELETE') {
      await route.fulfill({ status: 405, body: '' })
      return
    }
    const id = decodeURIComponent(request.url().split('/').pop() ?? '')
    deletes.push(id)
    uploads = uploads.filter((upload) => upload.id !== id)
    await route.fulfill({ status: 204 })
  })

  await page.goto('/uploads/')
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
  return { deletes, getUploads: () => uploads }
}

test.describe('uploads page', () => {
  test('asks anonymous visitors to sign in', async ({ page }) => {
    await openUploadsPage(page, { user: null })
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

  test('lists the user uploads with problem links, status and delete buttons', async ({
    page,
  }) => {
    await openUploadsPage(page, {
      user,
      uploads: [
        {
          id: 'u1',
          problemId: 'berlin52',
          tourCost: 7542,
          description: '2-opt notes',
          createdAt: Date.UTC(2026, 11, 14),
          hidden: false,
        },
        {
          id: 'u2',
          problemId: 'eil51',
          tourCost: 430,
          description: null,
          createdAt: Date.UTC(2026, 11, 13),
          hidden: true,
        },
      ],
    })
    const section = page.locator('section[aria-label="Your uploads"]')
    await expect(section.locator('tbody tr')).toHaveCount(2)
    const first = section.locator('tbody tr').first()
    await expect(first.getByRole('link', { name: 'berlin52' })).toHaveAttribute(
      'href',
      '/problems/berlin52/',
    )
    await expect(first).toContainText('7542.00')
    await expect(first).toContainText('2-opt notes')
    await expect(first).toContainText('Published')
    await expect(
      first.getByRole('button', { name: /Delete upload/ }),
    ).toBeVisible()
    const second = section.locator('tbody tr').nth(1)
    await expect(second).toContainText('Hidden')
    await expect(second).toContainText('Managed by moderator')
    await expect(
      second.getByRole('button', { name: /Delete upload/ }),
    ).toHaveCount(0)
  })

  test('deletes an upload after confirmation and updates the list', async ({
    page,
  }) => {
    const opened = await openUploadsPage(page, {
      user,
      uploads: [
        {
          id: 'u1',
          problemId: 'berlin52',
          tourCost: 7542,
          description: null,
          createdAt: Date.UTC(2026, 11, 14),
          hidden: false,
        },
        {
          id: 'u2',
          problemId: 'eil51',
          tourCost: 430,
          description: null,
          createdAt: Date.UTC(2026, 11, 13),
          hidden: false,
        },
      ],
    })
    const section = page.locator('section[aria-label="Your uploads"]')
    await expect(section.locator('tbody tr')).toHaveCount(2)
    page.once('dialog', (dialog) => void dialog.accept())
    await section
      .getByRole('button', { name: 'Delete upload for berlin52' })
      .click()
    await expect(section.getByRole('status')).toContainText('Upload deleted.')
    await expect(section.locator('tbody tr')).toHaveCount(1)
    await expect(section.locator('tbody tr')).toContainText('eil51')
    expect(opened.deletes).toEqual(['u1'])
    expect(opened.getUploads().map((upload) => upload.id)).toEqual(['u2'])
  })

  test('shows an empty state when the user has no uploads', async ({
    page,
  }) => {
    await openUploadsPage(page, { user })
    await expect(
      page.getByText('You have not uploaded any tour solutions yet.'),
    ).toBeVisible()
  })
})
