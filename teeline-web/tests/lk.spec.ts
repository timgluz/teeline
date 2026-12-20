import { expect, test, type Page } from '@playwright/test'

// E2E for the Lin-Kernighan explainer (/algorithms/lk/explainer/). The
// component hydrates with `client:visible`, so the helper scrolls it into view
// and advances one frame to confirm Preact is attached, then returns to frame 1.
//
// Note: the `break-used` skip (forced t_break already in the chain) and the
// depth-limit above depth 1 are unreachable in this UI on the pinned fixture;
// they are covered by Vitest cases in `src/explainers/lk-chain-algo.test.ts`
// (task 2.6) on the rejected first-search fixture and a maxDepth = 2 run.
async function waitHydrated(page: Page) {
  const root = page.locator('.lk-root')
  await root.scrollIntoViewIfNeeded()
  // Stage jumps are idempotent, so the retry loop below advances to frame 2 and
  // back to frame 1 once hydration is complete, without double-advancing.
  await expect(async () => {
    await page.getByRole('button', { name: '2. Candidate & Break' }).click()
    await expect(page.locator('.lk-hint')).toHaveText('frame 2/20', {
      timeout: 1000,
    })
  }).toPass({ timeout: 15_000 })
  await page.getByRole('button', { name: '1. Break Edge' }).click()
  await expect(page.locator('.lk-hint')).toHaveText('frame 1/20')
}

async function stepToEnd(page: Page, maxSteps = 500) {
  const step = page.getByRole('button', { name: 'Step forward' })
  for (let i = 0; i < maxSteps; i++) {
    if (await step.isDisabled()) return
    await step.click()
  }
}

test.describe('Lin-Kernighan explainer', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/algorithms/lk/explainer/')
    await waitHydrated(page)
  })

  test('renders the chain lesson by default', async ({ page }) => {
    await expect(page.locator('.lk-title')).toContainText('Lin-Kernighan ILS')
    await expect(page.getByRole('tab', { name: 'LK Chain' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    await expect(
      page.getByRole('tab', { name: 'Double-Bridge ILS' }),
    ).toHaveAttribute('aria-selected', 'false')
    await expect(page.locator('.lk-chain-canvas .lk-city')).toHaveCount(14)
    await expect(page.locator('.lk-chain-tab .lk-statgrid')).toContainText(
      '924.99',
    )
    await expect(page.locator('.lk-callout')).toContainText(
      'Break edge (2, 10)',
    )
    await expect(page.locator('.lk-callout')).toContainText('924.99')
    await expect(page.locator('.lk-stage-label')).toContainText('Break Edge')
  })

  test('Step then Back restores the identical frame', async ({ page }) => {
    await page.getByRole('button', { name: 'Step forward' }).click()
    await expect(page.locator('.lk-stage-label')).toContainText(
      'Candidate & Break',
    )
    await expect(page.locator('.lk-callout')).toContainText('Candidate 13')
    await page.getByRole('button', { name: 'Back', exact: true }).click()
    await expect(page.locator('.lk-stage-label')).toContainText('Break Edge')
    await expect(page.locator('.lk-callout')).toContainText(
      'Break edge (2, 10)',
    )
    await expect(page.locator('.lk-hint')).toHaveText('frame 1/20')
    await expect(page.locator('.lk-chain-tab .lk-statgrid')).toContainText(
      '924.99',
    )
  })

  test('steps through prune, pop, close, and apply in depth-5 mode', async ({
    page,
  }) => {
    await page.getByRole('button', { name: '3. Prune & Backtrack' }).click()
    await expect(page.locator('.lk-stage-label')).toContainText(
      'Prune & Backtrack',
    )
    await expect(page.locator('.lk-prune-tag')).toHaveText('g <= 0')
    await expect(page.locator('.lk-callout')).toContainText('<= 0')

    await page.getByRole('button', { name: 'Step forward' }).click()
    await expect(page.locator('.lk-pop-tag')).toHaveText('pop')
    await expect(page.locator('.lk-callout')).toContainText('Pop (13, 1)')

    await page.getByRole('button', { name: '5. Close & Validate' }).click()
    await expect(page.locator('.lk-callout')).toContainText('+67.43')
    await page.getByRole('button', { name: 'Step forward' }).click()
    await expect(page.locator('.lk-validity')).toContainText(
      'single cycle of 14',
    )

    await page.getByRole('button', { name: '6. Apply & Compare' }).click()
    await expect(page.locator('.lk-chain-tab .lk-statgrid')).toContainText(
      '857.56',
    )
    await expect(page.locator('.lk-callout')).toContainText(
      'improvement +67.43',
    )
    await expect(page.locator('.lk-callout')).toContainText('depth 2')
    await expect(page.locator('.lk-compare')).toContainText('no move')
  })

  test('depth toggle runs the real depth-1 baseline and back', async ({
    page,
  }) => {
    await page.getByRole('button', { name: 'Depth-1 (2-opt baseline)' }).click()
    await expect(
      page.getByRole('button', { name: 'Depth-1 (2-opt baseline)' }),
    ).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('.lk-hint')).toHaveText('frame 1/13')

    await page.getByRole('button', { name: '3. Prune & Backtrack' }).click()
    await expect(page.locator('.lk-callout')).toContainText(
      'Depth limit 1 reached',
    )

    await page.getByRole('button', { name: '5. Close & Validate' }).click()
    await expect(page.locator('.lk-validity')).toContainText('2-city cycle')
    await page.getByRole('button', { name: 'Step forward' }).click()
    await expect(page.locator('.lk-validity')).toContainText('3-city cycle')

    await page.getByRole('button', { name: '6. Apply & Compare' }).click()
    await expect(page.locator('.lk-callout')).toContainText('28 roots')
    await expect(page.locator('.lk-callout')).toContainText('No move')
    await expect(page.locator('.lk-chain-tab .lk-statgrid')).toContainText(
      '924.99',
    )

    await page.getByRole('button', { name: 'Depth-5 LK' }).click()
    await expect(
      page.getByRole('button', { name: 'Depth-5 LK' }),
    ).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('.lk-hint')).toHaveText('frame 1/20')
  })

  test('canvas draws the expected edge classes per frame', async ({ page }) => {
    // Frame 1: one broken edge.
    await expect(page.locator('.lk-chain-canvas .lk-broken')).toHaveCount(1)
    await expect(page.locator('.lk-chain-canvas .lk-added')).toHaveCount(0)

    // Frame 4 (first prune).
    await page.getByRole('button', { name: '3. Prune & Backtrack' }).click()
    await expect(page.locator('.lk-chain-canvas .lk-broken')).toHaveCount(2)
    await expect(page.locator('.lk-chain-canvas .lk-added')).toHaveCount(1)
    await expect(page.locator('.lk-chain-canvas .lk-pruned')).toHaveCount(1)

    // Frame 17 (winning close).
    await page.getByRole('button', { name: '5. Close & Validate' }).click()
    await expect(page.locator('.lk-chain-canvas .lk-broken')).toHaveCount(3)
    await expect(page.locator('.lk-chain-canvas .lk-added')).toHaveCount(2)
    await expect(page.locator('.lk-chain-canvas .lk-close')).toHaveCount(1)

    // Frame 19 (apply): full tour, no chain overlays.
    await page.getByRole('button', { name: '6. Apply & Compare' }).click()
    await expect(page.locator('.lk-chain-canvas .lk-tour-edge')).toHaveCount(14)
    await expect(page.locator('.lk-chain-canvas .lk-broken')).toHaveCount(0)
    await expect(page.locator('.lk-chain-canvas .lk-added')).toHaveCount(0)

    // Frame 12 of depth-1 (the three-city rejected close).
    await page.getByRole('button', { name: 'Depth-1 (2-opt baseline)' }).click()
    await page.getByRole('button', { name: '5. Close & Validate' }).click()
    await page.getByRole('button', { name: 'Step forward' }).click()
    await expect(page.locator('.lk-chain-canvas .lk-broken')).toHaveCount(2)
    await expect(page.locator('.lk-chain-canvas .lk-added')).toHaveCount(1)
    await expect(page.locator('.lk-chain-canvas .lk-close')).toHaveCount(1)
    await expect(page.locator('.lk-chain-canvas .lk-cycle2')).toHaveCount(3)
  })

  test('the depth-5 canvas has no second-cycle edges', async ({ page }) => {
    await page.getByRole('button', { name: '5. Close & Validate' }).click()
    await page.getByRole('button', { name: 'Step forward' }).click()
    await expect(page.locator('.lk-chain-canvas .lk-cycle2')).toHaveCount(0)
  })

  test('ILS tab keeps five statistics and reaches the done label', async ({
    page,
  }) => {
    await page.getByRole('tab', { name: 'Double-Bridge ILS' }).click()
    await expect(
      page.getByRole('tab', { name: 'Double-Bridge ILS' }),
    ).toHaveAttribute('aria-selected', 'true')
    const stats = page.locator('.lk-tab .lk-statgrid')
    await expect(stats).toContainText('Current dist')
    await expect(stats).toContainText('Best dist')
    await expect(stats).toContainText('Epoch')
    await expect(stats).toContainText('Plateau')
    await expect(stats).toContainText('Step')
    await stepToEnd(page)
    await expect(page.locator('.lk-phase')).toContainText('Done')
    await expect(page.locator('.lk-note')).toContainText('best found so far')
  })

  test('tabs keep their position when switching', async ({ page }) => {
    await page.getByRole('button', { name: 'Step forward' }).click()
    await expect(page.locator('.lk-hint')).toHaveText('frame 2/20')
    await page.getByRole('tab', { name: 'Double-Bridge ILS' }).click()
    await page.getByRole('tab', { name: 'LK Chain' }).click()
    await expect(page.locator('.lk-hint')).toHaveText('frame 2/20')
  })

  test('every control is keyboard operable', async ({ page }) => {
    await page.getByRole('tab', { name: 'Double-Bridge ILS' }).focus()
    await page.keyboard.press('Enter')
    await expect(
      page.getByRole('tab', { name: 'Double-Bridge ILS' }),
    ).toHaveAttribute('aria-selected', 'true')

    await page.getByRole('tab', { name: 'LK Chain' }).focus()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('tab', { name: 'LK Chain' })).toHaveAttribute(
      'aria-selected',
      'true',
    )

    await page.getByRole('button', { name: '3. Prune & Backtrack' }).focus()
    await page.keyboard.press('Enter')
    await expect(page.locator('.lk-stage-label')).toContainText(
      'Prune & Backtrack',
    )

    await page.getByRole('button', { name: 'Depth-1 (2-opt baseline)' }).focus()
    await page.keyboard.press('Enter')
    await expect(
      page.getByRole('button', { name: 'Depth-1 (2-opt baseline)' }),
    ).toHaveAttribute('aria-pressed', 'true')

    await page.getByRole('button', { name: 'Back', exact: true }).focus()
    await page.keyboard.press('Enter')
    await expect(page.locator('.lk-hint')).toHaveText('frame 1/13')

    await page.getByRole('button', { name: 'Run', exact: true }).focus()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible()

    await page.getByRole('button', { name: 'Reset' }).focus()
    await page.keyboard.press('Enter')
    await expect(page.locator('.lk-hint')).toHaveText('frame 1/13')
  })

  test('the live summary announces the frame', async ({ page }) => {
    const summary = page.locator('.lk-summary')
    await expect(summary).toHaveAttribute('role', 'status')
    await expect(summary).toHaveAttribute('aria-live', 'polite')
    await expect(summary).toContainText('Stage 1 of 6')
    await expect(summary).toContainText('Break edge (2, 10)')
    await page.getByRole('button', { name: 'Step forward' }).click()
    await expect(summary).toContainText('Stage 2 of 6')
  })

  test('reduced motion runs to the last frame in one jump', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.getByRole('button', { name: 'Run', exact: true }).click()
    await expect(page.locator('.lk-hint')).toHaveText('frame 20/20')
  })

  test('stays usable on a narrow viewport without horizontal scrolling', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 900 })
    await page.goto('/algorithms/lk/explainer/')
    await waitHydrated(page)
    await expect(page.locator('.lk-root')).toBeVisible()
    const hasHorizontalScroll = await page.evaluate(
      () =>
        document.documentElement.scrollWidth >
        document.documentElement.clientWidth,
    )
    expect(hasHorizontalScroll).toBe(false)
  })

  test('canvas and playback controls stay visible together at 390x844', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/algorithms/lk/explainer/')
    await waitHydrated(page)
    await page.getByRole('button', { name: '4. Extend Chain' }).click()
    for (let i = 0; i < 10; i++) {
      if ((await page.locator('.lk-hint').textContent()) === 'frame 10/20')
        break
      await page.getByRole('button', { name: 'Step forward' }).click()
    }
    await expect(page.locator('.lk-hint')).toHaveText('frame 10/20')
    await expect(page.locator('.lk-stage-label')).toContainText('Extend Chain')

    await page.locator('.lk-chain-canvas').scrollIntoViewIfNeeded()
    await expect(page.locator('.lk-chain-canvas')).toBeInViewport()
    for (const name of ['Back', 'Step forward', 'Run', 'Reset']) {
      await expect(
        page.getByRole('button', { name, exact: true }),
      ).toBeInViewport()
    }
    await expect(page.locator('.lk-chain-tab .lk-statgrid')).toContainText(
      'Gain',
    )
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    )
    expect(overflow).toBe(false)
  })

  test('no 2-opt text outside the baseline label', async ({ page }) => {
    const body = await page.locator('.lk-root').innerText()
    // The only 2-opt mentions are the depth-1 baseline toggle and the
    // comparison table title, both of which read "Depth-1 (2-opt baseline)".
    const lines = body.split('\n').filter((l) => l.includes('2-opt'))
    for (const line of lines) {
      expect(line.trim()).toBe('Depth-1 (2-opt baseline)')
    }
  })

  test('comparison table shows the computed depth-5 improvement', async ({
    page,
  }) => {
    // Depth-5 frame 20 (the default mode's last frame).
    await page.getByRole('button', { name: '6. Apply & Compare' }).click()
    await page.getByRole('button', { name: 'Step forward' }).click()
    const compare = page.locator('.lk-compare')
    await expect(compare).toContainText('improved by +67.43')
    await expect(compare).toContainText('857.56')
    await expect(compare).toContainText(
      'rescan of the new tour: no further move',
    )
    // The stats panel on frame 20 must agree: the improvement is +67.43, not
    // "no move".
    await expect(page.locator('.lk-chain-tab .lk-statgrid')).toContainText(
      '+67.43',
    )
    await expect(page.locator('.lk-chain-tab .lk-statgrid')).not.toContainText(
      'no move',
    )

    // Depth-1 frame 13 must show the same depth-5 result, not a fabricated one.
    await page.getByRole('button', { name: 'Depth-1 (2-opt baseline)' }).click()
    await page.getByRole('button', { name: '6. Apply & Compare' }).click()
    await expect(page.locator('.lk-compare')).toContainText(
      'improved by +67.43',
    )
    await expect(page.locator('.lk-compare')).toContainText('857.56')
  })

  test('stage 2 copy explains the forced break and stages 1 and 6 the roots', async ({
    page,
  }) => {
    // Frame 1: this is one root of 14 cities x 2 orientations = 28.
    await expect(page.locator('.lk-callout')).toContainText(
      '14 cities x 2 orientations = 28',
    )

    // Frame 2: the full gain arithmetic.
    await page.getByRole('button', { name: 'Step forward' }).click()
    await expect(page.locator('.lk-callout')).toContainText(
      'g1 = +13.38 after adding (10, 13)',
    )
    await expect(page.locator('.lk-callout')).toContainText(
      'forced break (13, 1) adds +42.54',
    )
    await expect(page.locator('.lk-callout')).toContainText(
      'running gain is +55.92',
    )

    // Frame 20: the roots explanation in the depth-1 comparison.
    await page.getByRole('button', { name: '6. Apply & Compare' }).click()
    await page.getByRole('button', { name: 'Step forward' }).click()
    await expect(page.locator('.lk-callout')).toContainText(
      '28 roots (14 cities x 2 orientations)',
    )
  })

  test('skipped probes are drawn from the open end and named in the copy', async ({
    page,
  }) => {
    await page.getByRole('button', { name: 'Step forward' }).click()
    // The real skip is (10, 9), so the dotted line starts at city 10.
    const skipLine = page.locator('.lk-chain-canvas .lk-probe-skip').first()
    await expect(skipLine).toHaveAttribute('x1', '199')
    await expect(skipLine).toHaveAttribute('y1', '256')
    await expect(skipLine).toHaveAttribute('x2', '232')
    await expect(skipLine).toHaveAttribute('y2', '224')
    await expect(page.locator('.lk-callout')).toContainText(
      'Skipped from 10: 9 (rank 0, tour edge)',
    )
  })

  test('footer shows the active tab city count', async ({ page }) => {
    await expect(page.locator('.lk-footer')).toContainText('cities: 14')
    await page.getByRole('tab', { name: 'Double-Bridge ILS' }).click()
    await expect(page.locator('.lk-footer')).toContainText('cities: 15')
  })

  test('tabs respond to arrow keys', async ({ page }) => {
    const chainTab = page.getByRole('tab', { name: 'LK Chain' })
    const ilsTab = page.getByRole('tab', { name: 'Double-Bridge ILS' })
    await chainTab.focus()
    await page.keyboard.press('ArrowRight')
    await expect(ilsTab).toHaveAttribute('aria-selected', 'true')
    await expect(ilsTab).toBeFocused()
    await page.keyboard.press('ArrowLeft')
    await expect(chainTab).toHaveAttribute('aria-selected', 'true')
  })

  test('Run is disabled on the last frame', async ({ page }) => {
    await page.getByRole('button', { name: '6. Apply & Compare' }).click()
    await page.getByRole('button', { name: 'Step forward' }).click()
    await expect(
      page.getByRole('button', { name: 'Run', exact: true }),
    ).toBeDisabled()
  })
})

test.describe('Lin-Kernighan explainer discoverability', () => {
  test('docs page links to the explainer', async ({ page }) => {
    await page.goto('/algorithms/lk/')
    const cta = page.getByRole('link', { name: /Open interactive explainer/ })
    await expect(cta).toHaveAttribute('href', '/algorithms/lk/explainer/')
  })

  test('the algorithms index lists the explainer', async ({ page }) => {
    await page.goto('/algorithms/')
    const row = page.getByRole('row').filter({ hasText: 'Lin-Kernighan' })
    await expect(
      row.getByRole('link', {
        name: /Open interactive explainer for Lin-Kernighan/,
      }),
    ).toBeVisible()
  })
})
