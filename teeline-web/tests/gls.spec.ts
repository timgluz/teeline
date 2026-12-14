import { test, expect, type Page } from '@playwright/test'

// E2E tests for the Guided Local Search explainer (/algorithms/gls/explainer/).
// The component hydrates with `client:visible`, so the helper scrolls it into view
// and probes the stage controls until Preact attaches, then returns to Stage 1.

async function waitHydrated(page: Page) {
  const root = page.locator('.gls-root')
  await root.scrollIntoViewIfNeeded()
  const label = page.locator('.gls-stage-label')
  await expect(async () => {
    await page.getByRole('button', { name: /2\. Edge Utilities/ }).click()
    await expect(label).toHaveText(/Edge Utilities/, { timeout: 1000 })
  }).toPass({ timeout: 15_000 })
  await page.getByRole('button', { name: /1\. Local Optimum/ }).click()
  await expect(label).toHaveText(/Local Optimum/)
}

async function setAlpha(page: Page, value: number) {
  await page.locator('#gls-alpha').evaluate((el, v) => {
    const setter = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      'value',
    )!.set!
    setter.call(el, String(v))
    el.dispatchEvent(new Event('input', { bubbles: true }))
  }, value)
}

async function gotoStage(page: Page, name: string) {
  await page.getByRole('button', { name: new RegExp(`\\. ${name}$`) }).click()
  await expect(page.locator('.gls-stage-label')).toContainText(name)
}

test.describe('GLS explainer', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/algorithms/gls/explainer/')
    await waitHydrated(page)
  })

  test('starts at the local optimum with g = 814.4, lambda = 0, and four rejected rows', async ({
    page,
  }) => {
    await expect(page.locator('.gls-title')).toContainText(
      'Guided Local Search',
    )
    await expect(page.locator('.gls-stage-label')).toContainText(
      'Local Optimum',
    )
    await expect(page.locator('.gls-callout')).toContainText('lambda = 0')
    await expect(page.locator('.gls-callout')).toContainText('814.4')
    await expect(page.locator('.gls-statgrid')).toContainText('814.4')
    await expect(page.locator('.gls-verdict-rejected')).toHaveCount(4)
    await expect(page.locator('.gls-map')).toHaveAttribute(
      'aria-hidden',
      'true',
    )
    await expect(page.locator('.gls-best-map')).toHaveAttribute(
      'aria-hidden',
      'true',
    )
    await expect(page.locator('.gls-summary')).toHaveAttribute(
      'aria-live',
      'polite',
    )
  })

  test('the six stage pills jump through the storyboard', async ({ page }) => {
    const names = [
      'Local Optimum',
      'Edge Utilities',
      'Penalty Field',
      'Escape Move',
      'Cascade and Best Tracking',
      'Final Unpenalized Polish',
    ]
    for (const name of names.slice(1)) {
      await gotoStage(page, name)
    }
  })

  test('a stage jump moves focus to the stage heading', async ({ page }) => {
    await page.getByRole('button', { name: /3\. Penalty Field/ }).click()
    await expect(page.locator('.gls-stage-label')).toBeFocused()
  })

  test('storyboard at 0.30: Stage 2 ranks (0,9) and halves its utility', async ({
    page,
  }) => {
    await gotoStage(page, 'Edge Utilities')
    await expect(page.locator('.gls-utility')).toContainText('(0,9)')
    await expect(page.locator('.gls-utility')).toContainText('116.73')
    await expect(page.locator('.gls-callout')).toContainText('116.73')
    // Step to the penalize frame.
    await page.locator('.gls-step').click()
    await expect(page.locator('.gls-callout')).toContainText('58.36')
    await expect(page.locator('.gls-callout')).toContainText(
      'p(0,9) goes 0 -> 1',
    )
  })

  test('storyboard at 0.30: Stage 3 shows lambda, h, and the selective refund', async ({
    page,
  }) => {
    await gotoStage(page, 'Penalty Field')
    await expect(page.locator('.gls-callout')).toContainText('24.43')
    await expect(page.locator('.gls-callout')).toContainText('838.8')
    const row14 = page.getByRole('button', { name: /Delta g \+14\.4/ })
    const row208 = page.getByRole('button', { name: /Delta g \+20\.8/ })
    const row246 = page.getByRole('button', { name: /Delta g \+24\.6/ })
    const row248 = page.getByRole('button', { name: /Delta g \+24\.8/ })
    await expect(row14).toContainText('0')
    await expect(row246).toContainText('0')
    await expect(row208).toContainText('-3.6')
    await expect(row208).toContainText('selected')
    await expect(row248).toContainText('+0.3')
    await expect(row248).toContainText('rejected')
  })

  test('storyboard at 0.30: best reaches 738.2 in Epoch 2 and g rises in Epoch 4', async ({
    page,
  }) => {
    await gotoStage(page, 'Cascade and Best Tracking')
    // Epoch 2: penalty + 3 moves + close = 5 frames.
    for (let i = 0; i < 4; i++) await page.locator('.gls-step').click()
    await expect(page.locator('.gls-statgrid')).toContainText('738.2')
    await expect(page.locator('.gls-callout')).toContainText('New best')
    // Epoch 3 (2 frames) + Epoch 4 (penalty + move + close) = 5 more steps to Epoch 4 close.
    for (let i = 0; i < 5; i++) await page.locator('.gls-step').click()
    await expect(page.locator('.gls-statgrid')).toContainText('748.2')
    await expect(page.locator('.gls-statgrid')).toContainText('738.2')
  })

  test('storyboard at 0.30: Stage 6 lists post-run utilities and off-tour penalties', async ({
    page,
  }) => {
    await gotoStage(page, 'Final Unpenalized Polish')
    await page.locator('.gls-step').click() // summary frame
    const utility = page.locator('.gls-utility')
    await expect(utility).toContainText('(0,1)')
    await expect(utility).toContainText('57.0')
    await expect(utility).toContainText('(5,7)')
    await expect(utility).toContainText('49.1')
    await expect(utility).toContainText('(3,5)')
    await expect(utility).toContainText('47.0')
    await expect(utility).toContainText('Off-tour penalties')
    await expect(utility).toContainText('(0,9)')
    await expect(utility).toContainText('(0,2)')
    await expect(utility).toContainText('(1,7)')
  })

  test('rendered teaching detail on frame 4a at 0.30', async ({ page }) => {
    await gotoStage(page, 'Escape Move')
    // Removed (0,9) from (260,195) to (175,115), dashed.
    const removed = await page.evaluate(() => {
      const lines = [...document.querySelectorAll('line.gls-edge-removed')]
      const l = lines.find(
        (x) => x.getAttribute('x1') === '260' && x.getAttribute('y1') === '195',
      )
      return l
        ? {
            x2: l.getAttribute('x2'),
            y2: l.getAttribute('y2'),
            dash: getComputedStyle(l).strokeDasharray,
          }
        : null
    })
    expect(removed).not.toBeNull()
    expect(removed!.x2).toBe('175')
    expect(removed!.y2).toBe('115')
    expect(removed!.dash).not.toBe('none')
    // Added (6,9) from (250,130) to (175,115).
    const added = await page.evaluate(() => {
      const lines = [...document.querySelectorAll('line.gls-edge-added')]
      return lines.some(
        (x) =>
          x.getAttribute('x1') === '250' &&
          x.getAttribute('y1') === '130' &&
          x.getAttribute('x2') === '175' &&
          x.getAttribute('y2') === '115',
      )
    })
    expect(added).toBe(true)
    // p=1 badge on the removed penalized edge.
    await expect(page.locator('.gls-badge-removed')).toContainText('p=1')
    // The callout names the arithmetic and the refund rule.
    await expect(page.locator('.gls-callout')).toContainText(
      '+20.8 + 24.43 * (-1) = -3.6',
    )
    await expect(page.locator('.gls-callout')).toContainText(
      'Removing a penalized edge refunds lambda',
    )
  })

  test('final-frame payoff at 0.30 agrees across all four surfaces', async ({
    page,
  }) => {
    await gotoStage(page, 'Final Unpenalized Polish')
    await page.locator('.gls-step').click() // summary frame
    await expect(page.locator('.gls-statgrid')).toContainText('738.2')
    await expect(page.locator('.gls-compare')).toContainText(
      '738.2 vs s0 814.4',
    )
    await expect(page.locator('.gls-compare')).toContainText('-76.2')
    await expect(page.locator('.gls-compare')).toContainText('-9.4%')
    await expect(page.locator('.gls-chart-best-label')).toContainText('738.2')
    await expect(page.locator('.gls-summary')).toContainText('best 738.2')
    // The polish frame states zero polish moves.
    await page.locator('.gls-back').click()
    await expect(page.locator('.gls-callout')).toContainText('0 moves')
  })

  test('final-frame payoff at 0.80 agrees and equals the 0.30 optimum', async ({
    page,
  }) => {
    await setAlpha(page, 0.8)
    await expect(page.locator('.gls-hint')).toHaveText('frame 1/25')
    await gotoStage(page, 'Final Unpenalized Polish')
    await page.locator('.gls-step').click()
    await expect(page.locator('.gls-statgrid')).toContainText('738.2')
    await expect(page.locator('.gls-compare')).toContainText(
      '738.2 vs s0 814.4',
    )
    await expect(page.locator('.gls-compare')).toContainText('-76.2')
    await expect(page.locator('.gls-compare')).toContainText('-9.4%')
    await expect(page.locator('.gls-chart-best-label')).toContainText('738.2')
    await expect(page.locator('.gls-summary')).toContainText('best 738.2')
  })

  test('final-frame payoff at 0.10 shows no improvement without a negative zero', async ({
    page,
  }) => {
    await setAlpha(page, 0.1)
    await expect(page.locator('.gls-hint')).toHaveText('frame 1/19')
    await gotoStage(page, 'Final Unpenalized Polish')
    await page.locator('.gls-step').click()
    await expect(page.locator('.gls-statgrid')).toContainText('814.4')
    await expect(page.locator('.gls-compare')).toContainText(
      '814.4 vs s0 814.4',
    )
    await expect(page.locator('.gls-compare')).toContainText('0.0')
    await expect(page.locator('.gls-compare')).toContainText('0.0%')
    await expect(page.locator('.gls-compare')).not.toContainText('-0.0')
    await expect(page.locator('.gls-compare')).toContainText(
      'No improvement on s0 was found within 6 epochs',
    )
    await expect(page.locator('.gls-chart-best-label')).toContainText('814.4')
    await expect(page.locator('.gls-summary')).toContainText('best 814.4')
  })

  test('empty and alternate branches: no-move at 0.10 and the Epoch 6 escape', async ({
    page,
  }) => {
    await setAlpha(page, 0.1)
    await expect(page.locator('.gls-hint')).toHaveText('frame 1/19')
    await gotoStage(page, 'Escape Move')
    await expect(page.locator('.gls-callout')).toContainText(
      'No move this epoch',
    )
    await expect(page.locator('.gls-callout')).toContainText('+12.7')
    // Epoch 6 takes +14.4 with Delta p = -2 and Delta h = -1.9.
    await gotoStage(page, 'Cascade and Best Tracking')
    for (let i = 0; i < 9; i++) await page.locator('.gls-step').click()
    await expect(page.locator('.gls-callout')).toContainText('-2)')
    await expect(page.locator('.gls-callout')).toContainText('-1.9')
  })

  test('at 0.35 the +24.8 row reads improves h, not best', async ({ page }) => {
    await setAlpha(page, 0.35)
    await expect(page.locator('.gls-hint')).toHaveText('frame 1/23')
    await gotoStage(page, 'Penalty Field')
    const row248 = page.getByRole('button', { name: /Delta g \+24\.8/ })
    await expect(row248).toContainText('improves h, not best')
  })

  test('the Epoch 5 close at 0.30 reads equal to best', async ({ page }) => {
    await gotoStage(page, 'Cascade and Best Tracking')
    // Epoch 2 (5) + Epoch 3 (2) + Epoch 4 (3) + Epoch 5 (penalty + move + close).
    for (let i = 0; i < 12; i++) await page.locator('.gls-step').click()
    await expect(page.locator('.gls-hint')).toHaveText(/frame 19\/23/)
    await expect(page.locator('.gls-callout')).toContainText('equals best')
  })

  test('changing alpha pauses and rebuilds on later stages but keeps early frames', async ({
    page,
  }) => {
    // On Stage 1, changing alpha keeps the position.
    await expect(page.locator('.gls-hint')).toHaveText('frame 1/23')
    await setAlpha(page, 0.8)
    await expect(page.locator('.gls-stage-label')).toContainText(
      'Local Optimum',
    )
    await expect(page.locator('.gls-hint')).toHaveText('frame 1/25')
    // Returning to 0.30 restores the default trace.
    await setAlpha(page, 0.3)
    await expect(page.locator('.gls-hint')).toHaveText('frame 1/23')
    // On Stage 5, changing alpha returns to the first Penalty Field frame.
    await gotoStage(page, 'Cascade and Best Tracking')
    await setAlpha(page, 0.8)
    await expect(page.locator('.gls-stage-label')).toContainText(
      'Penalty Field',
    )
  })

  test('pinning the +14.4 row previews (1,9) and (4,7) without moving playback', async ({
    page,
  }) => {
    await gotoStage(page, 'Penalty Field')
    await page.getByRole('button', { name: /Delta g \+14\.4/ }).click()
    // The preview overlay is present.
    await expect(page.locator('.gls-preview')).toHaveCount(1)
    // Frame index, g, h, best unchanged.
    await expect(page.locator('.gls-hint')).toHaveText('frame 4/23')
    await expect(page.locator('.gls-statgrid')).toContainText('814.4')
    await expect(page.locator('.gls-summary')).toContainText('Inspecting swap')
    await expect(page.locator('.gls-summary')).toContainText('to (1,9),(4,7)')
    await expect(page.locator('.gls-summary')).toContainText('Delta g +14.4')
  })

  test('every control is keyboard operable', async ({ page }) => {
    await page.locator('.gls-step').focus()
    await page.keyboard.press('Enter')
    await expect(page.locator('.gls-stage-label')).toContainText(
      'Edge Utilities',
    )

    await page.getByRole('button', { name: /3\. Penalty Field/ }).focus()
    await page.keyboard.press('Enter')
    await expect(page.locator('.gls-stage-label')).toContainText(
      'Penalty Field',
    )

    await page.getByRole('button', { name: /Delta g \+14\.4/ }).focus()
    await page.keyboard.press('Enter')
    await expect(page.locator('.gls-summary')).toContainText('Inspecting swap')

    await page.locator('.gls-back').focus()
    await page.keyboard.press('Enter')
    await expect(page.locator('.gls-stage-label')).toContainText(
      'Edge Utilities',
    )

    await page.locator('.gls-run').focus()
    await page.keyboard.press('Enter')
    await expect(page.locator('.gls-run')).toHaveText('Pause')

    await page.locator('.gls-reset').focus()
    await page.keyboard.press('Enter')
    await expect(page.locator('.gls-stage-label')).toContainText(
      'Local Optimum',
    )
    await expect(page.locator('.gls-run')).toHaveText('Run')
  })

  test('the slider changes by 0.05 with arrow keys', async ({ page }) => {
    const slider = page.locator('#gls-alpha')
    await slider.focus()
    await expect(slider).toHaveValue('0.3')
    await page.keyboard.press('ArrowRight')
    await expect(slider).toHaveValue('0.35')
    await page.keyboard.press('ArrowLeft')
    await expect(slider).toHaveValue('0.3')
  })

  test('reduced motion Run jumps to the final frame', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.locator('.gls-run').click()
    await expect(page.locator('.gls-stage-label')).toContainText(
      'Final Unpenalized Polish',
    )
    await expect(page.locator('.gls-hint')).toHaveText('frame 23/23')
  })

  test('stays usable on 390px and 320px without horizontal scrolling', async ({
    page,
  }) => {
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 900 })
      await page.goto('/algorithms/gls/explainer/')
      await waitHydrated(page)
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1,
      )
      expect(overflow, `${width}px overflows`).toBe(false)
      // Swap rows keep a 44px tap target at the Penalty Field stage.
      await gotoStage(page, 'Penalty Field')
      const box = await page
        .getByRole('button', { name: /Delta g \+14\.4/ })
        .boundingBox()
      expect(box!.height).toBeGreaterThanOrEqual(44)
    }
  })
})

test.describe('GLS explainer discoverability', () => {
  test('docs page links to the explainer', async ({ page }) => {
    await page.goto('/algorithms/gls/')
    const cta = page.getByRole('link', { name: /Open interactive explainer/ })
    await expect(cta).toHaveAttribute('href', '/algorithms/gls/explainer/')
  })

  test('the algorithms index lists the explainer', async ({ page }) => {
    await page.goto('/algorithms/')
    const row = page.getByRole('row').filter({ hasText: 'Guided Local Search' })
    await expect(
      row.getByRole('link', {
        name: /Open interactive explainer for Guided Local Search/,
      }),
    ).toBeVisible()
  })
})
