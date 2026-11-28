import { test, expect } from '@playwright/test'

// E2E smoke tests for the POPMUSIC explainer (/algorithms/popmusic/explainer/).
// The component hydrates with `client:visible`, so the helper scrolls it into
// view and probes the stage controls until Preact is attached, then returns to
// Seed Tour.
//
// Note: the `within eps` verdict is unreachable in this UI — every non-splice
// window on the pinned fixture returns the identity order. It is covered by a
// Vitest case in `src/explainers/popmusic-algo.test.ts` (task 1.4) on a
// mirror-symmetric window whose DP order differs but whose cost ties exactly.
// The verdict is still explained in the on-page legend.
async function waitHydrated(page: import('@playwright/test').Page) {
  const root = page.locator('.pm-root')
  await root.scrollIntoViewIfNeeded()
  const label = page.locator('.pm-stage-label')
  await expect(async () => {
    await page.getByRole('button', { name: /2\. Pin and Cut/ }).click()
    await expect(label).toHaveText('Pin and Cut', { timeout: 1000 })
  }).toPass({ timeout: 15_000 })
  await page.getByRole('button', { name: /1\. Seed Tour/ }).click()
  await expect(label).toHaveText('Seed Tour')
}

const STAGE_NAMES = [
  'Seed Tour',
  'Pin and Cut',
  'Offset-0 Scan',
  'Half-Shift Repair',
  'Tolerance & Convergence',
]

test.describe('POPMUSIC explainer', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/algorithms/popmusic/explainer/')
    await waitHydrated(page)
  })

  test('starts at Seed Tour with the pinned tour and its length', async ({
    page,
  }) => {
    await expect(page.locator('.pm-title')).toContainText('POPMUSIC')
    await expect(page.locator('.pm-stage-label')).toHaveText('Seed Tour')
    await expect(page.locator('.pm-city')).toHaveCount(16)
    await expect(page.locator('.pm-callout')).toContainText(
      'total length 900.132',
    )
    await expect(page.locator('.pm-callout')).toContainText('warm start')
    await expect(page.locator('.pm-statgrid')).toContainText('total length')
    await expect(page.locator('.pm-statgrid')).toContainText('900.132')
    await expect(page.locator('.pm-back')).toBeDisabled()
    await expect(
      page.getByRole('button', { name: /1\. Seed Tour/ }),
    ).toHaveAttribute('aria-pressed', 'true')
    // The map and ring are decorative: aria-hidden, with a text summary instead.
    await expect(page.locator('.pm-map')).toHaveAttribute('aria-hidden', 'true')
    await expect(page.locator('.pm-ring')).toHaveAttribute(
      'aria-hidden',
      'true',
    )
    await expect(page.locator('.pm-summary')).toContainText('Stage 1')
  })

  test('the five stage pills jump through the storyboard', async ({ page }) => {
    const label = page.locator('.pm-stage-label')
    for (const name of STAGE_NAMES.slice(1)) {
      await page
        .getByRole('button', { name: new RegExp(`\\. ${escapeRe(name)}$`) })
        .click()
      await expect(label).toHaveText(name)
    }
  })

  test('a stage jump moves focus to the stage heading', async ({ page }) => {
    await page.getByRole('button', { name: /3\. Offset-0 Scan/ }).click()
    await expect(page.locator('.pm-stage-label')).toBeFocused()
  })

  test('steps through the offset-0 scan: W0 splice, W6/W12 unchanged, seam', async ({
    page,
  }) => {
    await page.getByRole('button', { name: /3\. Offset-0 Scan/ }).click()
    const callout = page.locator('.pm-callout')
    const stats = page.locator('.pm-statgrid')

    // W0 splices.
    await expect(callout).toContainText('Window W0')
    await expect(callout).toContainText('Spliced')
    await expect(callout).toContainText('-81.645')
    await expect(stats).toContainText('818.487')

    // W6 unchanged, and the delta reads 0.000 rather than a signed zero.
    await page.locator('.pm-step').click()
    await expect(callout).toContainText('Window W6')
    await expect(callout).toContainText('identity order')
    await expect(stats).not.toContainText('−0.000')
    await expect(stats).toContainText('0.000')

    // W12 unchanged (wraps).
    await page.locator('.pm-step').click()
    await expect(callout).toContainText('Window W12')
    await expect(callout).toContainText('identity order')

    // Seam summary names the W6/W12 boundary and the surviving crossing.
    await page.locator('.pm-step').click()
    await expect(callout).toContainText('crossing')
    await expect(callout).toContainText('W6 and W12')
    await expect(page.locator('.pm-seam-marker')).toHaveCount(1)
  })

  test('the half-shift repair removes the crossing and pass 2 stops early', async ({
    page,
  }) => {
    await page.getByRole('button', { name: /4\. Half-Shift Repair/ }).click()
    const callout = page.locator('.pm-callout')
    const stats = page.locator('.pm-statgrid')

    // Stage 4 opens at W3 (unchanged), then W9 splices.
    await expect(callout).toContainText('Window W3')
    await page.locator('.pm-step').click()
    await expect(callout).toContainText('Window W9')
    await expect(callout).toContainText('Spliced')
    await expect(callout).toContainText('-77.939')
    await expect(stats).toContainText('740.548')

    // W15 wraps across 15 -> 0.
    await page.locator('.pm-step').click()
    await expect(callout).toContainText('Window W15')
    await expect(page.locator('.pm-stage-label')).toHaveText(
      'Half-Shift Repair',
    )

    // Pass 2 runs six unchanged windows then stops at pass 2.
    await page
      .getByRole('button', { name: /5\. Tolerance & Convergence/ })
      .click()
    for (let i = 0; i < 6; i++) await page.locator('.pm-step').click()
    await expect(page.locator('.pm-stage-label')).toHaveText(
      'Tolerance & Convergence',
    )
    await expect(callout).toContainText('zero splices')
    await expect(callout).toContainText('pass 2')
    await expect(callout).toContainText('Without the R/2 scan')
    await expect(callout).toContainText('818.487')
    await expect(stats).toContainText('740.548')
    await expect(page.locator('.pm-seam-marker')).toHaveCount(0)
  })

  test('Step then Back restores the identical frame', async ({ page }) => {
    await page.locator('.pm-step').click()
    await expect(page.locator('.pm-stage-label')).toHaveText('Pin and Cut')
    await expect(page.locator('.pm-callout')).toContainText('stay pinned')
    await expect(page.locator('.pm-hint')).toHaveText('frame 2/16')
    await page.locator('.pm-back').click()
    await expect(page.locator('.pm-stage-label')).toHaveText('Seed Tour')
    await expect(page.locator('.pm-callout')).toContainText(
      'total length 900.132',
    )
    await expect(page.locator('.pm-hint')).toHaveText('frame 1/16')
    await expect(page.locator('.pm-statgrid')).toContainText('900.132')
  })

  test('Run advances and Reset rewinds', async ({ page }) => {
    await page.locator('.pm-run').click()
    await expect(page.locator('.pm-stage-label')).not.toHaveText('Seed Tour', {
      timeout: 5_000,
    })
    await page.locator('.pm-run').click()
    await page.locator('.pm-reset').click()
    await expect(page.locator('.pm-stage-label')).toHaveText('Seed Tour')
  })

  test('scan mode toggle: Offset 0 only leaves the crossing and a higher length', async ({
    page,
  }) => {
    // Default mode ends at 740.548 with no crossing.
    await page
      .getByRole('button', { name: /5\. Tolerance & Convergence/ })
      .click()
    for (let i = 0; i < 6; i++) await page.locator('.pm-step').click()
    await expect(page.locator('.pm-statgrid')).toContainText('740.548')
    await expect(page.locator('.pm-seam-marker')).toHaveCount(0)

    // Switch to Offset 0 only: pauses and returns to the first Offset-0 Scan frame.
    await page.getByRole('button', { name: 'Offset 0 only' }).click()
    await expect(page.locator('.pm-stage-label')).toHaveText('Offset-0 Scan')
    await expect(
      page.getByRole('button', { name: 'Offset 0 only' }),
    ).toHaveAttribute('aria-pressed', 'true')

    // Run to the end: 818.487 with the seam crossing still present.
    await page
      .getByRole('button', { name: /5\. Tolerance & Convergence/ })
      .click()
    for (let i = 0; i < 3; i++) await page.locator('.pm-step').click()
    await expect(page.locator('.pm-statgrid')).toContainText('818.487')
    await expect(page.locator('.pm-seam-marker')).toHaveCount(1)
    await expect(page.locator('.pm-callout')).toContainText('With the R/2 scan')
    await expect(page.locator('.pm-callout')).toContainText('740.548')

    // Switch back: returns to the first scan frame and restores the repair.
    await page.getByRole('button', { name: 'Offset 0 + R/2' }).click()
    await expect(page.locator('.pm-stage-label')).toHaveText('Offset-0 Scan')
    await page
      .getByRole('button', { name: /5\. Tolerance & Convergence/ })
      .click()
    for (let i = 0; i < 6; i++) await page.locator('.pm-step').click()
    await expect(page.locator('.pm-statgrid')).toContainText('740.548')
    await expect(page.locator('.pm-seam-marker')).toHaveCount(0)
  })

  test('switching scan mode on the seed tour keeps the position', async ({
    page,
  }) => {
    await expect(page.locator('.pm-hint')).toHaveText('frame 1/16')
    await page.getByRole('button', { name: 'Offset 0 only' }).click()
    await expect(page.locator('.pm-stage-label')).toHaveText('Seed Tour')
    await expect(page.locator('.pm-hint')).toHaveText('frame 1/11')
    await page.getByRole('button', { name: 'Offset 0 + R/2' }).click()
    await expect(page.locator('.pm-hint')).toHaveText('frame 1/16')
  })

  test('switching scan mode pauses playback and keeps a stage-3 position', async ({
    page,
  }) => {
    await page.getByRole('button', { name: /3\. Offset-0 Scan/ }).click()
    await page.locator('.pm-run').click()
    await expect(page.locator('.pm-run')).toHaveText('⏸ Pause')

    await page.getByRole('button', { name: 'Offset 0 only' }).click()
    await expect(page.locator('.pm-run')).toHaveText('▶ Run')
    await expect(page.locator('.pm-stage-label')).toHaveText('Offset-0 Scan')

    const hint = await page.locator('.pm-hint').textContent()
    expect(hint).toMatch(/^frame [3-5]\/11$/)
    await page.waitForTimeout(1200)
    await expect(page.locator('.pm-hint')).toHaveText(hint!)
  })

  test('window slots pin details without moving playback', async ({ page }) => {
    await page.getByRole('button', { name: /3\. Offset-0 Scan/ }).click()
    // W0 slot is evaluated: it shows costs and the splice verdict.
    await page.getByRole('button', { name: /W0: splice/ }).click()
    await expect(page.locator('.pm-inspector')).toContainText('Window W0')
    await expect(page.locator('.pm-inspector')).toContainText('current 308.622')
    await expect(page.locator('.pm-inspector')).toContainText(
      'candidate 226.977',
    )
    await expect(page.locator('.pm-inspector')).toContainText('splice')
    await expect(page.locator('.pm-summary')).toContainText('Inspecting W0')
    await expect(page.locator('.pm-summary')).toContainText('current 308.622')
    await expect(page.locator('.pm-stage-label')).toHaveText('Offset-0 Scan')
    await expect(page.locator('.pm-hint')).toHaveText('frame 3/16')

    // A pending offset-3 slot reveals no costs.
    await page.getByRole('button', { name: /W3: not yet evaluated/ }).click()
    await expect(page.locator('.pm-inspector')).toContainText('Window W3')
    await expect(page.locator('.pm-inspector')).toContainText(
      'not yet evaluated',
    )
    await expect(page.locator('.pm-inspector')).not.toContainText('current')
    await expect(page.locator('.pm-summary')).toContainText('Inspecting W3')
    await expect(page.locator('.pm-summary')).toContainText('not yet evaluated')
    await expect(page.locator('.pm-stage-label')).toHaveText('Offset-0 Scan')
    await expect(page.locator('.pm-hint')).toHaveText('frame 3/16')
  })

  test('every control is keyboard operable', async ({ page }) => {
    await page.locator('.pm-step').focus()
    await page.keyboard.press('Enter')
    await expect(page.locator('.pm-stage-label')).toHaveText('Pin and Cut')

    await page.getByRole('button', { name: /3\. Offset-0 Scan/ }).focus()
    await page.keyboard.press('Enter')
    await expect(page.locator('.pm-stage-label')).toHaveText('Offset-0 Scan')

    await page.getByRole('button', { name: /W0: splice/ }).focus()
    await page.keyboard.press('Enter')
    await expect(page.locator('.pm-inspector')).toContainText('Window W0')

    await page.getByRole('button', { name: 'Offset 0 only' }).focus()
    await page.keyboard.press('Enter')
    await expect(
      page.getByRole('button', { name: 'Offset 0 only' }),
    ).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('.pm-stage-label')).toHaveText('Offset-0 Scan')

    await page.locator('.pm-back').focus()
    await page.keyboard.press('Enter')
    await expect(page.locator('.pm-stage-label')).toHaveText('Pin and Cut')

    await page.locator('.pm-run').focus()
    await page.keyboard.press('Enter')
    await expect(page.locator('.pm-run')).toHaveText('⏸ Pause')

    await page.locator('.pm-reset').focus()
    await page.keyboard.press('Enter')
    await expect(page.locator('.pm-stage-label')).toHaveText('Seed Tour')
    await expect(page.locator('.pm-run')).toHaveText('▶ Run')
  })

  test('the summary is the live region and the stage label is focusable', async ({
    page,
  }) => {
    await expect(page.locator('.pm-stage-label')).not.toHaveAttribute(
      'aria-live',
      'polite',
    )
    await expect(page.locator('.pm-summary')).toHaveAttribute(
      'aria-live',
      'polite',
    )
    await page.getByRole('button', { name: /2\. Pin and Cut/ }).click()
    await expect(page.locator('.pm-stage-label')).toBeFocused()
    await expect(page.locator('.pm-summary')).toContainText('Pin and Cut')
  })

  test('reduced motion runs to the end in one jump', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.locator('.pm-run').click()
    await expect(page.locator('.pm-stage-label')).toHaveText(
      'Tolerance & Convergence',
    )
    await expect(page.locator('.pm-statgrid')).toContainText('740.548')
  })

  test('stays usable on a narrow viewport without horizontal scrolling', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 900 })
    await page.goto('/algorithms/popmusic/explainer/')
    await waitHydrated(page)
    await expect(page.locator('.pm-root')).toBeVisible()
    await expect(page.locator('.pm-map')).toBeVisible()
    await expect(page.locator('.pm-ring')).toBeVisible()
    const hasHorizontalScroll = await page.evaluate(
      () =>
        document.documentElement.scrollWidth >
        document.documentElement.clientWidth,
    )
    expect(hasHorizontalScroll).toBe(false)
  })
})

test.describe('POPMUSIC explainer discoverability', () => {
  test('docs page links to the explainer', async ({ page }) => {
    await page.goto('/algorithms/popmusic/')
    const cta = page.getByRole('link', { name: /Open interactive explainer/ })
    await expect(cta).toHaveAttribute('href', '/algorithms/popmusic/explainer/')
  })

  test('the algorithms index lists the explainer', async ({ page }) => {
    await page.goto('/algorithms/')
    const row = page.getByRole('row').filter({ hasText: 'POPMUSIC' })
    await expect(
      row.getByRole('link', {
        name: /Open interactive explainer for POPMUSIC/,
      }),
    ).toBeVisible()
  })
})

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}
