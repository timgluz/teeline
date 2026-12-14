import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { expect, test, type Page } from '@playwright/test'

function fixture(name: string): string {
  return readFileSync(
    fileURLToPath(new URL(`../src/lib/__fixtures__/${name}`, import.meta.url)),
    'utf8',
  )
}

const INDEX = JSON.stringify({
  schema_version: 2,
  generated_at: '2026-10-11T12:05:56Z',
  tier: 'a',
  budgets: {
    constructive: { seconds: 30, agreed: false },
    exact: { seconds: 60, agreed: false },
    local: { seconds: 300, agreed: false },
    meta: { seconds: 300, agreed: true },
    utility: { seconds: 60, agreed: false },
  },
  solvers: [],
  problems: [{ id: 'berlin52', cities: 52 }],
})

const INDEX_WITHOUT_BERLIN52 = JSON.stringify({
  schema_version: 2,
  generated_at: '2026-10-12T09:00:00Z',
  tier: 'a',
  budgets: {
    constructive: { seconds: 30, agreed: false },
    exact: { seconds: 60, agreed: false },
    local: { seconds: 300, agreed: false },
    meta: { seconds: 300, agreed: true },
    utility: { seconds: 60, agreed: false },
  },
  solvers: [],
  problems: [{ id: 'att48', cities: 48 }],
})

interface MockSolution {
  id: string
  uploader: string
  description: string | null
  tourCost: number
  createdAt: number
  mine: boolean
}

interface MockUser {
  id: string
  displayName: string | null
  createdAt: number
}

interface OpenOptions {
  user?: MockUser | null
  solutions?: MockSolution[]
  shard?: 'ok' | 'absent'
  listed?: boolean
  onUpload?: (
    body: Record<string, unknown>,
  ) => { status: number; body: Record<string, unknown> } | null
}

interface OpenedPage {
  posts: Record<string, unknown>[]
  deletes: string[]
  getSolutions: () => MockSolution[]
}

async function openProblem(
  page: Page,
  options: OpenOptions = {},
): Promise<OpenedPage> {
  let solutions = [...(options.solutions ?? [])]
  const posts: Record<string, unknown>[] = []
  const deletes: string[] = []
  const index = options.listed === false ? INDEX_WITHOUT_BERLIN52 : INDEX
  const shard =
    options.shard === 'absent' ? null : fixture('problem-berlin52.json')

  await page.route('**/bench/v2/index.json', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: index,
    }),
  )
  await page.route('**/bench/v2/problems/*.json', (route) =>
    route.fulfill(
      shard
        ? { status: 200, contentType: 'application/json', body: shard }
        : { status: 404, contentType: 'application/json', body: '{}' },
    ),
  )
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
  await page.route(/\/api\/solutions(\?.*)?$/, async (route) => {
    const request = route.request()
    if (request.method() === 'GET') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ solutions }),
      })
      return
    }
    if (request.method() === 'POST') {
      const body = request.postDataJSON() as Record<string, unknown>
      posts.push(body)
      const custom = options.onUpload?.(body)
      if (custom) {
        await route.fulfill({
          status: custom.status,
          contentType: 'application/json',
          body: JSON.stringify(custom.body),
        })
        return
      }
      const createdAt = 1_755_000_000_000 + posts.length
      const created: MockSolution = {
        id: `s-upload-${posts.length}`,
        uploader: options.user?.displayName?.trim() || 'Anonymous',
        description:
          typeof body.description === 'string' && body.description.trim()
            ? body.description.trim()
            : null,
        tourCost: 7600,
        createdAt,
        mine: true,
      }
      solutions = [...solutions, created]
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          id: created.id,
          tourCost: created.tourCost,
          createdAt,
        }),
      })
      return
    }
    await route.fulfill({ status: 405, body: '' })
  })
  await page.route(/\/api\/solutions\/[^/?]+$/, async (route) => {
    const request = route.request()
    if (request.method() !== 'DELETE') {
      await route.fulfill({ status: 405, body: '' })
      return
    }
    const id = decodeURIComponent(request.url().split('/').pop() ?? '')
    deletes.push(id)
    solutions = solutions.filter((solution) => solution.id !== id)
    await route.fulfill({ status: 204 })
  })

  await page.goto('/problems/berlin52/')
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
  return { posts, deletes, getSolutions: () => solutions }
}

const ada: MockUser = { id: 'u1', displayName: 'Ada', createdAt: 1 }

test.describe('problem page user solutions', () => {
  test('keeps user uploads separate from published results and shows comparison and notes', async ({
    page,
  }) => {
    await openProblem(page, {
      user: ada,
      solutions: [
        {
          id: 's-mine',
          uploader: 'Ada',
          description: '2-opt with NN seed',
          tourCost: 7600,
          createdAt: Date.UTC(2026, 11, 14),
          mine: true,
        },
        {
          id: 's-other',
          uploader: 'Grace',
          description: null,
          tourCost: 7741,
          createdAt: Date.UTC(2026, 11, 13),
          mine: false,
        },
      ],
    })

    const official = page.locator('#results')
    const user = page.locator('#user-solutions')
    await expect(
      official.getByRole('heading', { name: 'Published results' }),
    ).toBeVisible()
    await expect(
      user.getByRole('heading', { name: 'User solutions' }),
    ).toBeVisible()
    await expect(
      user.getByRole('heading', { name: 'Upload a tour' }),
    ).toBeVisible()
    await expect(user.locator('tbody tr')).toHaveCount(2)

    await expect(user).toContainText(
      "These are not part of Teeline's published benchmark results.",
    )
    await expect(official).not.toContainText('2-opt with NN seed')
    await expect(official.locator('tbody tr')).toHaveCount(8)

    const first = user.locator('tbody tr').first()
    await expect(first).toContainText('Ada')
    await expect(first.getByRole('link', { name: 'Ada' })).toHaveAttribute(
      'href',
      '/profile/',
    )
    await expect(user.locator('tbody tr').nth(1).locator('a')).toHaveCount(0)
    await expect(first).toContainText('7600.00')
    await expect(first).toContainText('0.77%')
    await expect(first).toContainText(
      'Beats or ties 7 of 8 published configs; 0.77% above best published median',
    )
    const notesToggle = first.getByRole('button', { name: 'Show notes' })
    await expect(notesToggle).toHaveAttribute('aria-expanded', 'false')
    await expect(user.locator('[data-description-row]')).toHaveCount(0)
    await notesToggle.click()
    await expect(
      first.getByRole('button', { name: 'Hide notes' }),
    ).toHaveAttribute('aria-expanded', 'true')
    await expect(user.locator('[data-description-row]')).toContainText(
      '2-opt with NN seed',
    )
    await first.getByRole('button', { name: 'Hide notes' }).click()
    await expect(user.locator('[data-description-row]')).toHaveCount(0)
    await expect(first).toContainText('2026-12-14')
    await expect(
      first.getByRole('button', { name: 'Delete solution by Ada' }),
    ).toBeVisible()
    await expect(
      user
        .locator('tbody tr')
        .nth(1)
        .getByRole('button', {
          name: /Delete solution/,
        }),
    ).toHaveCount(0)
  })

  test('shows anonymous visitors the list and a passkey prompt without an upload form', async ({
    page,
  }) => {
    await openProblem(page, {
      user: null,
      solutions: [
        {
          id: 's-other',
          uploader: 'Brisk Badger',
          description: null,
          tourCost: 7741,
          createdAt: Date.UTC(2026, 11, 13),
          mine: false,
        },
      ],
    })

    const user = page.locator('#user-solutions')
    await expect(
      user.getByRole('heading', { name: 'Sign in to upload a solution' }),
    ).toBeVisible()
    await expect(
      user.getByRole('button', { name: 'Create a passkey' }),
    ).toBeVisible()
    await expect(
      user.getByRole('button', { name: 'Sign in with passkey' }),
    ).toBeVisible()
    await expect(user.locator('input[type="file"]')).toHaveCount(0)
    await expect(user.locator('tbody tr')).toHaveCount(1)
    await expect(user.locator('tbody tr')).toContainText('Brisk Badger')
  })

  test('labels an optimal upload as an optimal solution', async ({ page }) => {
    await openProblem(page, {
      user: null,
      solutions: [
        {
          id: 's-optimal',
          uploader: 'Brisk Badger',
          description: null,
          tourCost: 7542,
          createdAt: Date.UTC(2026, 11, 13),
          mine: false,
        },
      ],
    })
    const row = page.locator('#user-solutions tbody tr').first()
    await expect(row).toHaveAttribute('data-optimal', 'true')
    await expect(row.locator('td').nth(3)).toHaveText('Optimal')
    await expect(row).toContainText(
      'Optimal solution; beats or ties 8 of 8 published configs; matches best published median',
    )
  })

  test('opens the profile page from the owner uploader name', async ({
    page,
  }) => {
    await openProblem(page, {
      user: ada,
      solutions: [
        {
          id: 's-mine',
          uploader: 'Ada',
          description: null,
          tourCost: 7600,
          createdAt: Date.UTC(2026, 11, 14),
          mine: true,
        },
      ],
    })
    const user = page.locator('#user-solutions')
    await expect(user.locator('tbody tr')).toHaveCount(1)
    await user.getByRole('link', { name: 'Ada' }).last().click()
    await expect(page).toHaveURL(/\/profile\/$/)
    await expect(
      page.getByRole('heading', { name: 'Profile', level: 1 }),
    ).toBeVisible()
    await expect(page.getByLabel('Display name')).toHaveValue('Ada')
  })

  test('publishes a tour with a solver description and reloads the list', async ({
    page,
  }) => {
    const opened = await openProblem(page, { user: ada })
    const user = page.locator('#user-solutions')
    await expect(
      user.getByRole('heading', { name: 'Upload a tour' }),
    ).toBeVisible()

    await user.locator('input[type="file"]').setInputFiles({
      name: 'berlin52.tour',
      mimeType: 'text/plain',
      buffer: Buffer.from('NAME: berlin52\nTOUR_SECTION\n1\n2\n-1\nEOF'),
    })
    await user.getByLabel('Solver notes (optional)').fill('NN seed notes')
    await user.getByRole('button', { name: 'Publish solution' }).click()

    await expect(user.getByRole('status')).toContainText('Solution published.')
    await expect(user.locator('tbody tr')).toHaveCount(1)
    await expect(user.locator('tbody tr')).toContainText('Ada')
    await expect(user.locator('tbody tr')).not.toContainText('NN seed notes')
    await user.getByRole('button', { name: 'Show notes' }).click()
    await expect(user.locator('[data-description-row]')).toContainText(
      'NN seed notes',
    )
    expect(opened.posts).toHaveLength(1)
    expect(opened.posts[0]).toMatchObject({
      problemId: 'berlin52',
      fileName: 'berlin52.tour',
      description: 'NN seed notes',
    })
    expect(String(opened.posts[0].tour)).toContain('TOUR_SECTION')

    await user.locator('input[type="file"]').setInputFiles([])
    await expect(user.getByLabel('Solver notes (optional)')).toHaveValue('')
  })

  test('checks tour file extension, emptiness and size before sending', async ({
    page,
  }) => {
    const opened = await openProblem(page, { user: ada })
    const user = page.locator('#user-solutions')
    await expect(
      user.getByRole('heading', { name: 'Upload a tour' }),
    ).toBeVisible()
    const input = user.locator('input[type="file"]')
    const publish = user.getByRole('button', { name: 'Publish solution' })

    await input.setInputFiles({
      name: 'berlin52.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('TOUR_SECTION\n1\n-1\n'),
    })
    await expect(user.getByRole('alert')).toContainText('Choose a .tour file.')
    await expect(publish).toBeDisabled()

    await input.setInputFiles({
      name: 'empty.tour',
      mimeType: 'text/plain',
      buffer: Buffer.from(''),
    })
    await expect(user.getByRole('alert')).toContainText(
      'The tour file is empty.',
    )
    await expect(publish).toBeDisabled()

    await input.setInputFiles({
      name: 'big.tour',
      mimeType: 'text/plain',
      buffer: Buffer.alloc(256 * 1024 + 1, 65),
    })
    await expect(user.getByRole('alert')).toContainText(
      'Tour files must be 256 KiB or smaller.',
    )
    await expect(publish).toBeDisabled()
    expect(opened.posts).toHaveLength(0)
  })

  test('shows server validation and spam errors without adding a row', async ({
    page,
  }) => {
    const opened = await openProblem(page, {
      user: ada,
      onUpload: (body) => {
        if (String(body.tour).includes('nope')) {
          return {
            status: 400,
            body: { error: 'invalid token nope in TOUR_SECTION' },
          }
        }
        if (String(body.description).includes('spam')) {
          return {
            status: 400,
            body: {
              error:
                'Description looks like spam. Revise it or leave it blank.',
            },
          }
        }
        return null
      },
    })
    const user = page.locator('#user-solutions')
    await expect(
      user.getByRole('heading', { name: 'Upload a tour' }),
    ).toBeVisible()
    const input = user.locator('input[type="file"]')
    const publish = user.getByRole('button', { name: 'Publish solution' })

    await input.setInputFiles({
      name: 'bad.tour',
      mimeType: 'text/plain',
      buffer: Buffer.from('NAME: bad\nTOUR_SECTION\n1\nnope\n-1\n'),
    })
    await publish.click()
    await expect(user.getByRole('alert')).toContainText('invalid token nope')
    await expect(user.locator('tbody tr')).toHaveCount(0)

    await input.setInputFiles({
      name: 'spam.tour',
      mimeType: 'text/plain',
      buffer: Buffer.from('NAME: ok\nTOUR_SECTION\n1\n-1\n'),
    })
    await user.getByLabel('Solver notes (optional)').fill('spam offer')
    await publish.click()
    await expect(user.getByRole('alert')).toContainText(
      'Description looks like spam',
    )
    await expect(user.locator('tbody tr')).toHaveCount(0)
    expect(opened.posts).toHaveLength(2)
  })

  test('marks comparison unavailable when the shard is absent or unlisted', async ({
    page,
  }) => {
    await openProblem(page, {
      user: null,
      shard: 'absent',
      solutions: [
        {
          id: 's-other',
          uploader: 'Anonymous',
          description: null,
          tourCost: 7741,
          createdAt: Date.UTC(2026, 11, 13),
          mine: false,
        },
      ],
    })
    const user = page.locator('#user-solutions')
    await expect(user.locator('tbody tr')).toHaveCount(1)
    await expect(
      user.locator('tbody tr').first().getByText('Comparison unavailable'),
    ).toBeVisible()

    await page.unroute('**/bench/v2/index.json')
    await page.route('**/bench/v2/index.json', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: INDEX_WITHOUT_BERLIN52,
      }),
    )
    await page.unroute('**/bench/v2/problems/*.json')
    await page.route('**/bench/v2/problems/*.json', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: fixture('problem-berlin52.json'),
      }),
    )
    await page.reload()
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
    await expect(
      page
        .locator('#user-solutions tbody tr')
        .first()
        .getByText('Comparison unavailable'),
    ).toBeVisible()
  })

  test('deletes only the owner upload after confirmation', async ({ page }) => {
    const opened = await openProblem(page, {
      user: ada,
      solutions: [
        {
          id: 's-mine',
          uploader: 'Ada',
          description: null,
          tourCost: 7600,
          createdAt: Date.UTC(2026, 11, 14),
          mine: true,
        },
        {
          id: 's-other',
          uploader: 'Grace',
          description: null,
          tourCost: 7741,
          createdAt: Date.UTC(2026, 11, 13),
          mine: false,
        },
      ],
    })
    const user = page.locator('#user-solutions')
    await expect(user.locator('tbody tr')).toHaveCount(2)
    page.once('dialog', (dialog) => void dialog.accept())
    await user.getByRole('button', { name: 'Delete solution by Ada' }).click()

    await expect(user.getByRole('status')).toContainText('Solution deleted.')
    await expect(user.locator('tbody tr')).toHaveCount(1)
    await expect(user.locator('tbody tr')).toContainText('Grace')
    expect(opened.deletes).toEqual(['s-mine'])
    expect(opened.getSolutions().map((solution) => solution.id)).toEqual([
      's-other',
    ])
  })

  test('does not overflow horizontally at 390px with a long description', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await openProblem(page, {
      user: ada,
      solutions: [
        {
          id: 's-mine',
          uploader: 'Ada',
          description: 'x'.repeat(500),
          tourCost: 7600,
          createdAt: Date.UTC(2026, 11, 14),
          mine: true,
        },
      ],
    })
    const user = page.locator('#user-solutions')
    await expect(user.locator('tbody tr')).toHaveCount(1)
    await user.getByRole('button', { name: 'Show notes' }).click()
    await expect(user.locator('[data-description-row]')).toContainText(
      'x'.repeat(500),
    )
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    )
    expect(overflow).toBe(false)
  })
})
