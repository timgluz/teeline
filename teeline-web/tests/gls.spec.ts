import { test, expect, type Page } from '@playwright/test'

// E2E tests for the Guided Local Search explainer (/algorithms/gls/explainer/).
// The component hydrates with `client:visible`, so the helper scrolls it into view
// and probes the stage controls until Preact attaches, then returns to Stage 1.
//
// Unreachable branches: tie-all maximum utilities, a polish that makes a move, and
// penalties above 1 never occur on the pinned fixture at any slider value. They are
// covered by Vitest in src/explainers/gls-algo.test.ts (tasks 1.4 and 1.6).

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

// Playback controls exist in two locations (top near the explanation, bottom);
// only one is visible at a time, so use role-based locators for the visible one.
const stepBtn = (page: Page) =>
  page.getByRole('button', { name: 'Step forward', exact: true })
const backBtn = (page: Page) =>
  page.getByRole('button', { name: 'Back', exact: true })
const runBtn = (page: Page) =>
  page.getByRole('button', { name: /^(Run|Pause)$/ })
const resetBtn = (page: Page) =>
  page.getByRole('button', { name: 'Reset', exact: true })

const STAGE_NAMES = [
  'Local Optimum',
  'Edge Utilities',
  'Penalty Field',
  'Escape Move',
  'Cascade and Best Tracking',
  'Final Unpenalized Polish',
]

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
    await expect(page.locator('.gls-callout')).toContainText('λ')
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
    // The slider names its derived value as the Epoch 1 lambda.
    await expect(page.locator('.gls-slider-lambda')).toContainText('Epoch 1')
    await expect(page.locator('.gls-slider-lambda math')).not.toHaveCount(0)
    // The intro states the maximum-utility rule.
    await expect(page.locator('.gls-sub')).toContainText('maximum-utility edge')
  })

  test('the six stage pills jump through the storyboard', async ({ page }) => {
    for (const name of STAGE_NAMES.slice(1)) {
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
    await expect(page.locator('.gls-callout')).toContainText('tie-all rule')
    await stepBtn(page).click()
    await expect(page.locator('.gls-callout')).toContainText('58.36')
    await expect(page.locator('.gls-callout')).toContainText('p(0,9) goes 0→1')
    // The frame 2b table is identified as the pre-penalty ranking, and its
    // (0,9) row still shows the pre-penalty p=0 / utility 116.73.
    await expect(page.locator('.gls-utility-title')).toContainText(
      'Ranking before this penalty',
    )
    const row09 = page.locator('.gls-utility-table tbody tr').filter({
      hasText: '(0,9)',
    })
    await expect(row09.locator('td').nth(2)).toHaveText('0')
    await expect(row09.locator('td').nth(3)).toHaveText('116.73')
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
    for (let i = 0; i < 4; i++) await stepBtn(page).click()
    await expect(page.locator('.gls-statgrid')).toContainText('738.2')
    await expect(page.locator('.gls-callout')).toContainText('New best')
    for (let i = 0; i < 5; i++) await stepBtn(page).click()
    await expect(page.locator('.gls-statgrid')).toContainText('748.2')
    await expect(page.locator('.gls-statgrid')).toContainText('738.2')
  })

  test('best is not revealed before the epoch that finds it', async ({
    page,
  }) => {
    await gotoStage(page, 'Cascade and Best Tracking')
    // Epoch 2 penalty frame (frame 7): best is still 814.4.
    await expect(page.locator('.gls-statgrid')).toContainText('814.4')
    await expect(page.locator('.gls-statgrid')).not.toContainText('738.2')
    await expect(page.locator('.gls-best-cost')).toHaveText('814.4')
    await expect(page.locator('.gls-summary')).toContainText('best 814.4')
    // Step through Epoch 2 (penalty + 3 moves) to its close frame.
    for (let i = 0; i < 4; i++) await stepBtn(page).click()
    await expect(page.locator('.gls-statgrid')).toContainText('738.2')
    await expect(page.locator('.gls-best-cost')).toHaveText('738.2')
    await expect(page.locator('.gls-summary')).toContainText('best 738.2')
  })

  test('Stage 5 penalty frames derive lambda and h from the frame', async ({
    page,
  }) => {
    await gotoStage(page, 'Cascade and Best Tracking')
    const callout = page.locator('.gls-callout')
    // Stage 5 must not reuse the Stage 2 "lambda is still 0" wording.
    await expect(callout).not.toContainText('is still 0')
    await expect(callout.locator('math')).not.toHaveCount(0)
    const calloutText = await callout.innerText()
    expect(calloutText).not.toContain('alpha *')
    expect(calloutText).not.toContain('sum(p)')
    await expect(callout).toContainText('25.06')
    await expect(callout).toContainText('860.3')
    // Statistics and live summary agree with the callout.
    await expect(page.locator('.gls-statgrid')).toContainText('835.2')
    await expect(page.locator('.gls-statgrid')).toContainText('860.3')
    await expect(page.locator('.gls-summary')).toContainText('g 835.2')
    await expect(page.locator('.gls-summary')).toContainText('h 860.3')
    await expect(page.locator('.gls-summary')).toContainText('lambda 25.06')
  })

  test('storyboard at 0.30: Stage 6 lists complete post-run utility rows', async ({
    page,
  }) => {
    await gotoStage(page, 'Final Unpenalized Polish')
    await stepBtn(page).click() // summary frame
    const rows = page.locator('.gls-utility-table tbody tr')
    await expect(rows).toHaveCount(3)
    const expected = [
      ['(0,1)', '114.0', '1', '57.0'],
      ['(5,7)', '98.2', '1', '49.1'],
      ['(3,5)', '93.9', '1', '47.0'],
    ]
    for (let i = 0; i < expected.length; i++) {
      const cells = rows.nth(i).locator('td')
      await expect(cells.nth(0)).toHaveText(expected[i][0])
      await expect(cells.nth(1)).toHaveText(expected[i][1])
      await expect(cells.nth(2)).toHaveText(expected[i][2])
      await expect(cells.nth(3)).toHaveText(expected[i][3])
    }
    const off = page.locator('.gls-utility-off')
    await expect(off).toContainText('Off-tour penalties')
    await expect(off).toContainText('(0,9)')
    await expect(off).toContainText('(0,2)')
    await expect(off).toContainText('(1,7)')
  })

  test('rendered teaching detail on frame 4a at 0.30', async ({ page }) => {
    await gotoStage(page, 'Escape Move')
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
    await expect(page.locator('.gls-badge-removed')).toContainText('p=1')
    // The callout labels the identity and names the deterministic rule.
    await expect(page.locator('.gls-callout')).toContainText('+20.8')
    await expect(page.locator('.gls-callout')).toContainText('−3.6')
    await expect(page.locator('.gls-callout')).toContainText(
      'Removing a penalized edge refunds',
    )
    await expect(page.locator('.gls-callout')).toContainText(
      'smallest negative Δh',
    )
    await expect(page.locator('.gls-callout')).toContainText(
      'deterministic best-improvement rule',
    )
  })

  test('Epoch 2 first move explains why undoing Epoch 1 loses', async ({
    page,
  }) => {
    await gotoStage(page, 'Cascade and Best Tracking')
    await stepBtn(page).click() // Epoch 2 move 1
    await expect(page.locator('.gls-callout')).toContainText('Undoing Epoch 1')
    await expect(page.locator('.gls-callout')).toContainText('refunds')
    await expect(page.locator('.gls-callout')).toContainText('charges it back')
  })

  test('Stage 5 move frames show the arithmetic line without a candidate preview', async ({
    page,
  }) => {
    await gotoStage(page, 'Cascade and Best Tracking')
    await stepBtn(page).click() // Epoch 2 move 1
    await expect(page.locator('.gls-arith')).toBeVisible()
    await expect(page.locator('.gls-s0-preview')).toHaveCount(0)
    await expect(page.locator('.gls-strip-row')).toHaveCount(0)
  })

  test('empty and alternate branches: no-move at 0.10 draws no replacement edges', async ({
    page,
  }) => {
    await setAlpha(page, 0.1)
    await expect(page.locator('.gls-hint')).toHaveText('frame 1/19')
    await gotoStage(page, 'Escape Move')
    await expect(page.locator('.gls-callout')).toContainText(
      'No move this epoch',
    )
    await expect(page.locator('.gls-callout')).toContainText('+12.7')
    // No replacement (added) edges are drawn on the no-move frame.
    await expect(page.locator('line.gls-edge-added')).toHaveCount(0)
    await expect(page.locator('line.gls-edge-removed')).toHaveCount(0)
    // Epoch 6 takes +14.4 with Delta p = -2 and Delta h = -1.9.
    await gotoStage(page, 'Cascade and Best Tracking')
    for (let i = 0; i < 9; i++) await stepBtn(page).click()
    await expect(page.locator('.gls-callout')).toContainText('−2')
    await expect(page.locator('.gls-callout')).toContainText('−1.9')
  })

  test('at 0.35 the +24.8 row reads improves h, not best', async ({ page }) => {
    await setAlpha(page, 0.35)
    await expect(page.locator('.gls-hint')).toHaveText('frame 1/23')
    await gotoStage(page, 'Penalty Field')
    const row248 = page.getByRole('button', { name: /Delta g \+24\.8/ })
    await expect(row248).toContainText('improves h, not best')
  })

  test('at 0.25 the accepted Epoch 3 escape shows a nonzero Delta h sign', async ({
    page,
  }) => {
    await setAlpha(page, 0.25)
    await expect(page.locator('.gls-hint')).toHaveText('frame 1/24')
    await gotoStage(page, 'Cascade and Best Tracking')
    // Epoch 2 (penalty + 2 moves + close = 4) then Epoch 3 (penalty + move 1 + move 2).
    for (let i = 0; i < 6; i++) await stepBtn(page).click()
    // The accepted move's arithmetic shows a negative Delta h, not 0.0.
    await expect(page.locator('.gls-callout')).toContainText('−0.023')
    await expect(page.locator('.gls-callout')).not.toContainText('= 0.0')
  })

  test('the Epoch 5 close at 0.30 reads equal to best', async ({ page }) => {
    await gotoStage(page, 'Cascade and Best Tracking')
    for (let i = 0; i < 12; i++) await stepBtn(page).click()
    await expect(page.locator('.gls-hint')).toHaveText(/frame 19\/23/)
    await expect(page.locator('.gls-callout')).toContainText('equals best')
  })

  test('changing alpha pauses and rebuilds on later stages but keeps early frames', async ({
    page,
  }) => {
    await expect(page.locator('.gls-hint')).toHaveText('frame 1/23')
    await setAlpha(page, 0.8)
    await expect(page.locator('.gls-stage-label')).toContainText(
      'Local Optimum',
    )
    await expect(page.locator('.gls-hint')).toHaveText('frame 1/25')
    await setAlpha(page, 0.3)
    await expect(page.locator('.gls-hint')).toHaveText('frame 1/23')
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
    await expect(page.locator('.gls-preview')).toHaveCount(1)
    await expect(page.locator('.gls-hint')).toHaveText('frame 4/23')
    await expect(page.locator('.gls-statgrid')).toContainText('814.4')
    await expect(page.locator('.gls-summary')).toContainText('Inspecting swap')
    await expect(page.locator('.gls-summary')).toContainText('to (1,9),(4,7)')
    await expect(page.locator('.gls-summary')).toContainText('Delta g +14.4')
  })

  test('Stage 4 inspection previews the swap on s0 without corrupting the executed move', async ({
    page,
  }) => {
    await gotoStage(page, 'Escape Move')
    // The executed move is drawn on the main map: two removed and two added edges.
    await expect(page.locator('.gls-map line.gls-edge-removed')).toHaveCount(2)
    await expect(page.locator('.gls-map line.gls-edge-added')).toHaveCount(2)
    // Activate the +14.4 candidate row.
    await page.getByRole('button', { name: /Delta g \+14\.4/ }).click()
    // A labelled candidate preview appears, drawing the swap on s0.
    await expect(page.locator('.gls-s0-preview')).toBeVisible()
    await expect(page.locator('.gls-s0-preview-title')).toContainText(
      'candidate preview on s0',
    )
    await expect(
      page.locator('.gls-s0-preview-map line.gls-edge-removed'),
    ).toHaveCount(2)
    await expect(
      page.locator('.gls-s0-preview-map line.gls-edge-added'),
    ).toHaveCount(2)
    // The executed move map is intact (still two removed and two added edges),
    // and no inline preview overlay is drawn over it.
    await expect(page.locator('.gls-map line.gls-edge-removed')).toHaveCount(2)
    await expect(page.locator('.gls-map line.gls-edge-added')).toHaveCount(2)
    await expect(page.locator('.gls-map .gls-preview')).toHaveCount(0)
    // Inspection reaches the live summary without moving the frame.
    await expect(page.locator('.gls-summary')).toContainText('Inspecting swap')
    await expect(page.locator('.gls-hint')).toHaveText('frame 5/23')
  })

  test('every control is keyboard operable', async ({ page }) => {
    // Every stage pill.
    for (const name of STAGE_NAMES) {
      await page
        .getByRole('button', { name: new RegExp(`\\. ${name}$`) })
        .focus()
      await page.keyboard.press('Enter')
      await expect(page.locator('.gls-stage-label')).toContainText(name)
    }
    // Every swap row on the Penalty Field stage.
    await gotoStage(page, 'Penalty Field')
    for (const dg of ['\\+14\\.4', '\\+20\\.8', '\\+24\\.6', '\\+24\\.8']) {
      await page
        .getByRole('button', { name: new RegExp(`Delta g ${dg}`) })
        .focus()
      await page.keyboard.press('Enter')
      await expect(page.locator('.gls-summary')).toContainText(
        'Inspecting swap',
      )
    }
    // Playback controls.
    await backBtn(page).focus()
    await page.keyboard.press('Enter')
    await expect(page.locator('.gls-stage-label')).toContainText(
      'Edge Utilities',
    )
    await stepBtn(page).focus()
    await page.keyboard.press('Enter')
    await expect(page.locator('.gls-stage-label')).toContainText(
      'Penalty Field',
    )
    await runBtn(page).focus()
    await page.keyboard.press('Enter')
    await expect(runBtn(page)).toHaveText('Pause')
    await resetBtn(page).focus()
    await page.keyboard.press('Enter')
    await expect(page.locator('.gls-stage-label')).toContainText(
      'Local Optimum',
    )
    await expect(runBtn(page)).toHaveText('Run')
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
    await runBtn(page).click()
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
      await gotoStage(page, 'Penalty Field')
      // Every swap row, control, and the slider keeps at least a 44px tap target.
      const targets = [
        ...(await page.getByRole('button', { name: /Delta g/ }).all()),
        ...(await page
          .getByRole('button', { name: /Back|Step forward|Run|Pause|Reset/ })
          .all()),
        ...(await page.locator('.gls-stage-btn').all()),
        page.locator('#gls-alpha'),
      ]
      expect(targets.length).toBeGreaterThan(0)
      for (const t of targets) {
        const box = await t.boundingBox()
        expect(box!.width).toBeGreaterThanOrEqual(44)
        expect(box!.height).toBeGreaterThanOrEqual(44)
      }
    }
  })

  test('the explanation and advancing controls stay together on narrow screens', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto('/algorithms/gls/explainer/')
    await waitHydrated(page)
    await gotoStage(page, 'Escape Move')
    // Compact controls near the explanation are fully in view at Stage 4.
    await expect(page.locator('.gls-controls-top')).toBeInViewport({ ratio: 1 })
    await expect(page.locator('.gls-callout')).toBeInViewport({ ratio: 1 })
    await stepBtn(page).click()
    await expect(page.locator('.gls-hint')).toHaveText('frame 6/23')
    // Explanation and controls remain fully in view together after advancing.
    await expect(page.locator('.gls-callout')).toBeInViewport({ ratio: 1 })
    await expect(page.locator('.gls-controls-top')).toBeInViewport({ ratio: 1 })
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    )
    expect(overflow).toBe(false)
  })

  test('the chart is labelled as history and its endpoint labels do not overlap', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 800 })
    await page.goto('/algorithms/gls/explainer/')
    await waitHydrated(page)
    await expect(page.locator('.gls-chart-caption')).toContainText(
      'Completed epochs',
    )
    // At Stage 1 (epoch 0) g = h = best coincide, so the labels must not overlap.
    const boxes = await page.locator('.gls-chart-labels text').all()
    expect(boxes.length).toBe(3)
    const rects = await Promise.all(boxes.map((b) => b.boundingBox()))
    for (let i = 0; i < rects.length; i++) {
      for (let j = i + 1; j < rects.length; j++) {
        const a = rects[i]!
        const b = rects[j]!
        const overlap = !(
          a.x + a.width <= b.x ||
          b.x + b.width <= a.x ||
          a.y + a.height <= b.y ||
          b.y + b.height <= a.y
        )
        expect(overlap, `chart labels ${i} and ${j} overlap`).toBe(false)
      }
    }
  })
})

test.describe('final-frame payoff surfaces', () => {
  const modes = [
    { alpha: 0.3, cost: '738.2', delta: '-76.2', pct: '-9.4%' },
    { alpha: 0.8, cost: '738.2', delta: '-76.2', pct: '-9.4%' },
    { alpha: 0.1, cost: '814.4', delta: '0.0', pct: '0.0%' },
  ]
  const surfaces = ['stats', 'comparison', 'chart', 'summary'] as const

  async function openSummary(page: Page, alpha: number) {
    await page.goto('/algorithms/gls/explainer/')
    await waitHydrated(page)
    if (alpha !== 0.3) await setAlpha(page, alpha)
    await gotoStage(page, 'Final Unpenalized Polish')
    await stepBtn(page).click() // summary frame
  }

  for (const mode of modes) {
    for (const surface of surfaces) {
      test(`final ${surface} @${mode.alpha.toFixed(2)}`, async ({ page }) => {
        await openSummary(page, mode.alpha)
        if (surface === 'stats') {
          await expect(page.locator('.gls-statgrid')).toContainText(mode.cost)
          await expect(page.locator('.gls-statgrid')).toContainText(mode.delta)
          await expect(page.locator('.gls-statgrid')).toContainText(mode.pct)
        } else if (surface === 'comparison') {
          await expect(page.locator('.gls-compare')).toContainText(
            `${mode.cost} vs s0 814.4, ${mode.delta}, ${mode.pct}`,
          )
        } else if (surface === 'chart') {
          await expect(page.locator('.gls-chart-best-label')).toContainText(
            mode.cost,
          )
          await expect(page.locator('.gls-chart-best-label')).toContainText(
            mode.delta,
          )
          await expect(page.locator('.gls-chart-best-label')).toContainText(
            mode.pct,
          )
        } else {
          await expect(page.locator('.gls-summary')).toContainText(
            `best ${mode.cost}`,
          )
          await expect(page.locator('.gls-summary')).toContainText(mode.delta)
          await expect(page.locator('.gls-summary')).toContainText(mode.pct)
        }
      })
    }
  }

  test('the weak-alpha comparison line has explicit separators and no -0.0', async ({
    page,
  }) => {
    await openSummary(page, 0.1)
    const text = await page.locator('.gls-compare').textContent()
    expect(text).toContain('814.4 vs s0 814.4, 0.0, 0.0%')
    expect(text).not.toContain('-0.0')
    // The weak-alpha sentence is reported on the final frame.
    await expect(page.locator('.gls-compare')).toContainText(
      'No improvement on s0 was found within 6 epochs',
    )
  })

  test('the final chart best label stays inside the SVG bounds', async ({
    page,
  }) => {
    await openSummary(page, 0.3)
    const labelBox = await page.locator('.gls-chart-best-label').boundingBox()
    const svgBox = await page.locator('.gls-chart').boundingBox()
    expect(labelBox).not.toBeNull()
    expect(svgBox).not.toBeNull()
    expect(labelBox!.x + labelBox!.width).toBeLessThanOrEqual(
      svgBox!.x + svgBox!.width + 0.5,
    )
    expect(labelBox!.x).toBeGreaterThanOrEqual(svgBox!.x - 0.5)
  })

  test('polish frame states zero moves', async ({ page }) => {
    await page.goto('/algorithms/gls/explainer/')
    await waitHydrated(page)
    await gotoStage(page, 'Final Unpenalized Polish')
    await expect(page.locator('.gls-callout')).toContainText('0 moves')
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

test.describe('Stage 4 candidate preview stability (touch)', () => {
  test.use({ hasTouch: true })

  test('tap activates a candidate at 320px and 390px', async ({ page }) => {
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 800 })
      await page.goto('/algorithms/gls/explainer/')
      await waitHydrated(page)
      await gotoStage(page, 'Escape Move')
      const row = page.getByRole('button', { name: /Delta g \+14\.4/ })
      await row.scrollIntoViewIfNeeded()
      await row.tap()
      await expect(row).toHaveAttribute('aria-pressed', 'true')
      await expect(page.locator('.gls-s0-preview')).toBeVisible()
      await expect(
        page.locator('.gls-s0-preview-map line.gls-edge-removed'),
      ).toHaveCount(2)
      await expect(
        page.locator('.gls-s0-preview-map line.gls-edge-added'),
      ).toHaveCount(2)
      // Executed map, statistics, and playback unchanged.
      await expect(page.locator('.gls-map line.gls-edge-removed')).toHaveCount(
        2,
      )
      await expect(page.locator('.gls-map line.gls-edge-added')).toHaveCount(2)
      await expect(page.locator('.gls-hint')).toHaveText('frame 5/23')
      await expect(page.locator('.gls-statgrid')).toContainText('814.4')
      await expect(page.locator('.gls-summary')).toContainText(
        'Inspecting swap',
      )
    }
  })
})

test.describe('Stage 4 candidate preview stability (mouse)', () => {
  test('hover keeps the candidate row stable at 390px', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 })
    await page.goto('/algorithms/gls/explainer/')
    await waitHydrated(page)
    await gotoStage(page, 'Escape Move')
    const row = page.getByRole('button', { name: /Delta g \+14\.4/ })
    await row.scrollIntoViewIfNeeded()
    const before = await row.boundingBox()
    await row.hover()
    await expect(page.locator('.gls-s0-preview')).toBeVisible()
    await expect(
      page.locator('.gls-s0-preview-map line.gls-edge-removed'),
    ).toHaveCount(2)
    // The row must not shift as the preview appears.
    await page.waitForTimeout(250)
    const after = await row.boundingBox()
    expect(after!.x).toBeCloseTo(before!.x, 1)
    expect(after!.y).toBeCloseTo(before!.y, 1)
    // Executed map, statistics, and playback unchanged.
    await expect(page.locator('.gls-map line.gls-edge-removed')).toHaveCount(2)
    await expect(page.locator('.gls-hint')).toHaveText('frame 5/23')
    await expect(page.locator('.gls-statgrid')).toContainText('814.4')
  })
})
