import { test, expect, type Page, type Locator } from '@playwright/test'

// E2E tests for the Softassign explainer (/algorithms/softassign/explainer/).
// The component hydrates with `client:visible`, so the helper scrolls it into
// view and probes the stage controls until Preact attaches, then returns to
// frame 1.
//
// Unreachable branches: the two other tied covers (C1 reversed), a merge tie,
// and an all-zero Cold row are never reachable in the UI. They are covered by
// Vitest in src/explainers/softassign-algo.test.ts (tasks 1.3 to 1.5).

async function waitHydrated(page: Page) {
  const root = page.locator('.softassign-root')
  await root.scrollIntoViewIfNeeded()
  const label = page.locator('.sa-stage-label')
  await expect(async () => {
    await page.getByRole('button', { name: /2\. Sinkhorn Relaxation/ }).click()
    await expect(label).toHaveText(/Sinkhorn Relaxation/, { timeout: 1000 })
  }).toPass({ timeout: 15_000 })
  await page.getByRole('button', { name: /1\. Permutation Matrix/ }).click()
  await expect(label).toHaveText(/Permutation Matrix/)
}

const stepBtn = (page: Page) =>
  page.getByRole('button', { name: 'Step', exact: true })
const backBtn = (page: Page) =>
  page.getByRole('button', { name: 'Back', exact: true })
const runBtn = (page: Page) =>
  page.getByRole('button', { name: /^(Run|Pause)$/ })
const resetBtn = (page: Page) =>
  page.getByRole('button', { name: 'Reset', exact: true })

async function setMode(page: Page, mode: 'scan' | 'other') {
  const name = mode === 'scan' ? 'Solver scan order' : 'Other orientation of C2'
  await page.getByRole('radio', { name }).check()
}

async function gotoFrame(page: Page, n: number) {
  await resetBtn(page).click()
  for (let i = 1; i < n; i++) await stepBtn(page).click()
  await expect(page.locator('.sa-hint')).toHaveText(`frame ${n}/14`)
}

async function gotoStage(page: Page, name: string) {
  await page.getByRole('button', { name: new RegExp(`\\. ${name}$`) }).click()
  await expect(page.locator('.sa-stage-label')).toContainText(name)
}

/** The inner content-box right edge (outer right minus the plate padding). */
async function contentBoxRight(page: Page): Promise<number> {
  return page.locator('.plate--paper .p-2').evaluate((el) => {
    const r = el.getBoundingClientRect()
    const cs = getComputedStyle(el)
    return r.right - parseFloat(cs.paddingRight)
  })
}

/** A scroll-normalized bounding box (page coordinates). */
async function normBox(
  page: Page,
  locator: Locator,
): Promise<{ x: number; y: number; width: number; height: number }> {
  const box = await locator.boundingBox()
  const scroll = await page.evaluate(() => ({
    x: window.scrollX,
    y: window.scrollY,
  }))
  return {
    x: box!.x + scroll.x,
    y: box!.y + scroll.y,
    width: box!.width,
    height: box!.height,
  }
}

/** Minimum WCAG contrast over every matrix cell (value, diagonal, and sums). */
async function minCellContrast(page: Page): Promise<number> {
  return page.evaluate(() => {
    const cells = [...document.querySelectorAll('.sa-matrix td')]
    const canvas = document.createElement('canvas')
    canvas.width = 1
    canvas.height = 1
    const ctx = canvas.getContext('2d')!
    const rgb = (value: string): [number, number, number] => {
      ctx.clearRect(0, 0, 1, 1)
      ctx.fillStyle = value
      ctx.fillRect(0, 0, 1, 1)
      const d = ctx.getImageData(0, 0, 1, 1).data
      return [d[0], d[1], d[2]]
    }
    const lum = ([r, g, b]: [number, number, number]) => {
      const ch = (v: number) => {
        const x = v / 255
        return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4
      }
      return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b)
    }
    let min = Infinity
    for (const cell of cells) {
      const cs = getComputedStyle(cell)
      let bg = cs.backgroundColor
      let anc = cell.parentElement
      while ((bg === 'rgba(0, 0, 0, 0)' || bg === 'transparent') && anc) {
        bg = getComputedStyle(anc).backgroundColor
        anc = anc.parentElement
      }
      const fg = cs.color
      const [a, b] = [lum(rgb(bg)), lum(rgb(fg))].sort((x, y) => y - x)
      const ratio = (a + 0.05) / (b + 0.05)
      if (ratio < min) min = ratio
    }
    return min
  })
}

test.describe('Softassign explainer', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/algorithms/softassign/explainer/')
    await waitHydrated(page)
  })

  test('starts at the permutation matrix with cost 857.1 and a binary P', async ({
    page,
  }) => {
    await expect(page.locator('.sa-title')).toContainText('Softassign')
    await expect(page.locator('.sa-stage-label')).toContainText(
      'Permutation Matrix',
    )
    await expect(page.locator('.sa-callout')).toContainText('857.1')
    await expect(page.locator('.sa-statgrid')).toContainText('857.1')
    await expect(page.locator('.sa-map')).toHaveAttribute('aria-hidden', 'true')
    await expect(page.locator('.sa-summary')).toHaveAttribute(
      'aria-live',
      'polite',
    )
    // P has exactly eight 1.000 cells and the diagonal is excluded.
    await expect(
      page.locator('.sa-matrix tbody td.sa-cell').filter({ hasText: '1.000' }),
    ).toHaveCount(8)
    await expect(page.locator('.sa-matrix td.sa-diag')).toHaveCount(8)
    const cell = (i: number, j: number) =>
      page.locator('.sa-matrix tbody tr').nth(i).locator('td.sa-cell').nth(j)
    for (let i = 0; i < 8; i++) {
      await expect(cell(i, (i + 1) % 8)).toHaveText('1.000')
    }
    // The tie-break selector defaults to Solver scan order.
    await expect(
      page.getByRole('radio', { name: 'Solver scan order' }),
    ).toBeChecked()
  })

  test('the five stage pills jump through the storyboard', async ({ page }) => {
    const names = [
      'Permutation Matrix',
      'Sinkhorn Relaxation',
      'Annealing',
      'Hungarian Rounding',
      'Subtour Patching',
    ]
    for (const name of names) await gotoStage(page, name)
  })

  test('a stage jump moves focus to the stage heading', async ({ page }) => {
    await page.getByRole('button', { name: /3\. Annealing/ }).click()
    await expect(page.locator('.sa-stage-label')).toBeFocused()
  })

  test('Step then Back restores an identical frame', async ({ page }) => {
    await stepBtn(page).click()
    await expect(page.locator('.sa-hint')).toHaveText('frame 2/14')
    await expect(page.locator('.sa-frame-label')).toHaveText('sweep 1 row pass')
    await backBtn(page).click()
    await expect(page.locator('.sa-hint')).toHaveText('frame 1/14')
    await expect(page.locator('.sa-frame-label')).toHaveText(
      'Permutation Matrix',
    )
  })

  test('a stage pill pauses playback', async ({ page }) => {
    await runBtn(page).click()
    await expect(runBtn(page)).toHaveText('Pause')
    await page.getByRole('button', { name: /4\. Hungarian Rounding/ }).click()
    await expect(runBtn(page)).toHaveText('Run')
    await expect(page.locator('.sa-stage-label')).toContainText(
      'Hungarian Rounding',
    )
  })

  test('frame 2 shows the row pass with columns 0.810 to 1.209 and the not-P copy', async ({
    page,
  }) => {
    await gotoFrame(page, 2)
    await expect(page.locator('.sa-frame-label')).toHaveText('sweep 1 row pass')
    const callout = page.locator('.sa-callout')
    await expect(callout).toContainText('not from normalizing')
    await expect(page.locator('.sa-callout math')).not.toHaveCount(0)
    const calloutText = await callout.innerText()
    expect(calloutText).not.toContain('_')
    expect(calloutText).not.toContain('tau')
    expect(calloutText).not.toContain('*')
    expect(calloutText).not.toContain('!=')
    await expect(page.locator('.sa-statgrid')).toContainText('110.45')
    const colSums = await page
      .locator('.sa-matrix tfoot td.sa-sum')
      .allTextContents()
    // First 8 are column sums; drop the trailing total cell.
    const cols = colSums.slice(0, 8).map(Number)
    expect(Math.min(...cols)).toBeGreaterThanOrEqual(0.81)
    expect(Math.max(...cols)).toBeLessThanOrEqual(1.209)
  })

  test('frame 3 shows the column pass with rows 0.952 to 1.037', async ({
    page,
  }) => {
    await gotoFrame(page, 3)
    const callout = page.locator('.sa-callout')
    await expect(callout.locator('math')).not.toHaveCount(0)
    const calloutText = await callout.innerText()
    expect(calloutText).not.toContain('v_j')
    expect(calloutText).not.toContain('tau')
    expect(calloutText).not.toContain('*')
    expect(calloutText).not.toContain('!=')
    const rowSums = await page
      .locator('.sa-matrix tbody td.sa-sum')
      .allTextContents()
    const rows = rowSums.map(Number)
    expect(Math.min(...rows)).toBeGreaterThanOrEqual(0.952)
    expect(Math.max(...rows)).toBeLessThanOrEqual(1.037)
  })

  test('frame 4 shows the doubly stochastic matrix with max 0.258', async ({
    page,
  }) => {
    await gotoFrame(page, 4)
    await expect(page.locator('.sa-callout')).toContainText('doubly stochastic')
    await expect(page.locator('.sa-statgrid')).toContainText('0.258')
  })

  test('frames 5 to 7 cool through 110.45, 18.38, 0.0221 with max 0.258, 0.745, 1.000', async ({
    page,
  }) => {
    const expected = [
      { n: 5, tau: '110.45', max: '0.258' },
      { n: 6, tau: '18.38', max: '0.745' },
      { n: 7, tau: '0.0221', max: '1.000' },
    ]
    for (const e of expected) {
      await gotoFrame(page, e.n)
      await expect(page.locator('.sa-statgrid')).toContainText(e.tau)
      await expect(page.locator('.sa-statgrid')).toContainText(e.max)
    }
  })

  test('frame 7 shows 0.500 within the 3-city blocks and 1.000 in the pair', async ({
    page,
  }) => {
    await gotoFrame(page, 7)
    const cell = (i: number, j: number) =>
      page.locator('.sa-matrix tbody tr').nth(i).locator('td.sa-cell').nth(j)
    await expect(cell(0, 1)).toHaveText('0.500')
    await expect(cell(3, 4)).toHaveText('0.500')
    await expect(cell(3, 5)).toHaveText('0.500')
    await expect(cell(6, 7)).toHaveText('1.000')
  })

  test('frame 8 names the tie entries and the tied cover count', async ({
    page,
  }) => {
    await gotoFrame(page, 8)
    const callout = page.locator('.sa-callout')
    await expect(callout).toContainText('4 cycle covers')
    await expect(callout.locator('math')).not.toHaveCount(0)
    await expect(callout).toContainText('maximum assignment score 5.000')
    await expect(callout).toContainText('have two directions')
    await expect(callout).toContainText('holds C1 fixed and flips only C2')
    const calloutText = await callout.innerText()
    expect(calloutText).toContain('assignment score sums the selected')
    expect(calloutText).not.toContain('M_C2')
    expect(calloutText).not.toContain('->')
    expect(calloutText).not.toContain('_')
    expect(calloutText).not.toContain('*')
    await expect(page.locator('.sa-matrix td.sa-tie')).toHaveCount(2)
    // No cover edges on the tie frame.
    await expect(page.locator('.sa-map line.sa-edge')).toHaveCount(0)
  })

  test('frame 9 shows the cover with 589.9 and the arithmetic in each mode', async ({
    page,
  }) => {
    for (const mode of ['scan', 'other'] as const) {
      await setMode(page, mode)
      await gotoFrame(page, 9)
      await expect(page.locator('.sa-callout')).toContainText('589.9')
      await expect(page.locator('.sa-callout')).toContainText(
        '193.15 + 194.83 + 201.95 = 589.94',
      )
      await expect(page.locator('.sa-statgrid')).toContainText('589.9')
      await expect(page.locator('.sa-map line.sa-edge')).not.toHaveCount(0)
    }
  })

  test('rendered teaching detail on frame 11 in other-orientation mode', async ({
    page,
  }) => {
    await setMode(page, 'other')
    await gotoFrame(page, 11)
    const removed = await page.evaluate(() => {
      const l = [
        ...document.querySelectorAll('.sa-map line.sa-edge-removed'),
      ].find(
        (x) => x.getAttribute('x1') === '86' && x.getAttribute('y1') === '198',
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
    expect(removed!.x2).toBe('186')
    expect(removed!.y2).toBe('212')
    expect(removed!.dash).not.toBe('none')
    const added = await page.evaluate(() =>
      [...document.querySelectorAll('.sa-map line.sa-edge-added')].some(
        (x) =>
          x.getAttribute('x1') === '108' &&
          x.getAttribute('y1') === '42' &&
          x.getAttribute('x2') === '186' &&
          x.getAttribute('y2') === '212',
      ),
    )
    expect(added).toBe(true)
    await expect(page.locator('.sa-callout')).toContainText(
      '187.04 + 90.20 - 71.69 - 100.98 = +104.57',
    )
    await expect(page.locator('.sa-callout')).toContainText(
      'swap the successors of 1 and 6',
    )
  })

  test('rendered locked detour on frame 14 in other-orientation mode', async ({
    page,
  }) => {
    await setMode(page, 'other')
    await gotoFrame(page, 14)
    const d = await page.locator('.sa-map path.sa-detour').getAttribute('d')
    expect(d).toContain('M 108 42')
    expect(d).toContain('L 250 50')
    expect(d).toContain('L 190 68')
    expect(d).toContain('L 232 116')
    await expect(page.locator('.sa-callout')).toContainText('keeps every cycle')
  })

  test('frame 14 shows no matrix table, no curve, and the gap', async ({
    page,
  }) => {
    await gotoFrame(page, 14)
    await expect(page.locator('.sa-matrix')).toHaveCount(0)
    await expect(page.locator('.sa-curve')).toHaveCount(0)
    await expect(page.locator('.sa-statgrid')).toContainText('gap')
  })
})

test.describe('final-frame payoff surfaces', () => {
  const cases = [
    { mode: 'scan' as const, cost: '636.2', delta: '0.0', pct: '0.0%' },
    { mode: 'other' as const, cost: '687.7', delta: '+51.6', pct: '+8.1%' },
  ]
  const surfaces = ['stats', 'comparison', 'mode-table', 'summary'] as const

  async function openFinal(page: Page, mode: 'scan' | 'other') {
    await page.goto('/algorithms/softassign/explainer/')
    await waitHydrated(page)
    if (mode !== 'scan') await setMode(page, mode)
    await gotoFrame(page, 14)
  }

  for (const c of cases) {
    for (const surface of surfaces) {
      test(`final ${surface} @${c.mode}`, async ({ page }) => {
        await openFinal(page, c.mode)
        if (surface === 'stats') {
          await expect(page.locator('.sa-statgrid')).toContainText(c.cost)
          await expect(page.locator('.sa-statgrid')).toContainText(c.delta)
          await expect(page.locator('.sa-statgrid')).toContainText(c.pct)
        } else if (surface === 'comparison') {
          await expect(page.locator('.sa-compare')).toContainText(
            `${c.cost} vs optimum ${c.mode === 'scan' ? '636.2' : '636.2'}, ${c.delta}, ${c.pct}`,
          )
        } else if (surface === 'mode-table') {
          await expect(page.locator('.sa-mode-table')).toContainText(c.cost)
          await expect(page.locator('.sa-mode-table')).toContainText(c.delta)
          await expect(page.locator('.sa-mode-table')).toContainText(c.pct)
        } else {
          await expect(page.locator('.sa-summary')).toContainText(c.cost)
          await expect(page.locator('.sa-summary')).toContainText(c.delta)
          await expect(page.locator('.sa-summary')).toContainText(c.pct)
        }
      })
    }
  }

  test('the scan comparison never shows -0.0 or +0.0', async ({ page }) => {
    await openFinal(page, 'scan')
    const text = await page.locator('.sa-compare').textContent()
    expect(text).toContain('636.2 vs optimum 636.2, 0.0, 0.0%')
    expect(text).not.toContain('-0.0')
    expect(text).not.toContain('+0.0')
  })
})

test.describe('point-in-time state (task 4.5)', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/algorithms/softassign/explainer/')
    await waitHydrated(page)
  })

  test('frame 10 reads before merge 1 with the cover cost and 3 cycles', async ({
    page,
  }) => {
    await gotoFrame(page, 10)
    await expect(page.locator('.sa-frame-label')).toHaveText('before merge 1')
    await expect(page.locator('.sa-statgrid')).toContainText('589.9')
    await expect(page.locator('.sa-statgrid')).toContainText('cycles')
    await expect(
      page.locator('.sa-statvalue').filter({ hasText: '3' }).first(),
    ).toBeVisible()
  })

  test('frame 11 reads after merge 1 with the new cost and 2 cycles', async ({
    page,
  }) => {
    await gotoFrame(page, 11)
    await expect(page.locator('.sa-frame-label')).toHaveText('after merge 1')
    await expect(page.locator('.sa-statgrid')).toContainText('692.7')
    await expect(
      page.locator('.sa-statvalue').filter({ hasText: '2' }).first(),
    ).toBeVisible()
  })

  test('frame 6 marks step 5 current with steps 6 to 20 not yet run', async ({
    page,
  }) => {
    await gotoFrame(page, 6)
    await expect(page.locator('.sa-curve-current-label')).toContainText(
      'step 5',
    )
    await expect(page.locator('.sa-curve-notyet')).toHaveText(
      'steps 6 to 20 not yet run',
    )
  })

  test('the gap appears only on frame 14', async ({ page }) => {
    await gotoFrame(page, 9)
    await expect(page.locator('.sa-statgrid')).not.toContainText('gap')
    await gotoFrame(page, 14)
    await expect(page.locator('.sa-statgrid')).toContainText('gap')
  })
})

test.describe('rendered structure and geometry (task 4.6)', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/algorithms/softassign/explainer/')
    await waitHydrated(page)
  })

  test('math notation renders as MathML through Temml', async ({ page }) => {
    await gotoFrame(page, 2)
    await expect(page.locator('.sa-matrix caption math')).not.toHaveCount(0)
    await expect(page.locator('.sa-callout math')).not.toHaveCount(0)
    await gotoFrame(page, 6)
    const curve = page.locator('.sa-curve')
    await expect(curve).toContainText('τ')
    await expect(curve.locator('.sa-curve-sub')).toHaveText(['0', 'min'])
    await expect(curve.locator('.sa-curve-current-label')).toContainText('τ =')
  })

  test('the matrix table has 8 body rows, a header, a row-sum column, and a col-sum row', async ({
    page,
  }) => {
    await expect(page.locator('.sa-matrix thead th')).toHaveCount(10)
    await expect(page.locator('.sa-matrix tbody tr')).toHaveCount(8)
    await expect(page.locator('.sa-matrix thead th').last()).toHaveText(
      'row sum',
    )
    await expect(page.locator('.sa-matrix tfoot tr')).toHaveCount(1)
  })

  test('the candidate table lists headers, 4 rows, and 4 of 21 on frame 10', async ({
    page,
  }) => {
    await gotoFrame(page, 10)
    const headers = await page
      .locator('.sa-cand-table thead th')
      .allTextContents()
    expect(headers).toEqual(['Swap', 'Removed', 'Added', 'Delta', 'Verdict'])
    await expect(page.locator('.sa-cand-table tbody tr')).toHaveCount(4)
    await expect(page.locator('.sa-cand-table caption')).toContainText(
      '4 of 21 candidates',
    )
    await expect(page.locator('.sa-cand-row')).toHaveCount(4)
  })

  test('the mode comparison table has 2 rows and 6 headers', async ({
    page,
  }) => {
    await gotoFrame(page, 14)
    await expect(page.locator('.sa-mode-table thead th')).toHaveCount(6)
    await expect(page.locator('.sa-mode-table tbody tr')).toHaveCount(2)
  })

  test('cooling-curve labels stay inside the viewBox and do not overlap', async ({
    page,
  }) => {
    for (const n of [5, 6, 7]) {
      await gotoFrame(page, n)
      const svg = await page.locator('.sa-curve').boundingBox()
      const labels = await page.locator('.sa-curve .sa-curve-endpoint').all()
      const rects = await Promise.all(labels.map((l) => l.boundingBox()))
      for (const r of rects) {
        expect(r).not.toBeNull()
        expect(r!.x).toBeGreaterThanOrEqual(svg!.x - 0.5)
        expect(r!.y).toBeGreaterThanOrEqual(svg!.y - 0.5)
        expect(r!.x + r!.width).toBeLessThanOrEqual(svg!.x + svg!.width + 0.5)
        expect(r!.y + r!.height).toBeLessThanOrEqual(svg!.y + svg!.height + 0.5)
      }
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
          expect(
            overlap,
            `curve labels ${i} and ${j} overlap on frame ${n}`,
          ).toBe(false)
        }
      }
    }
  })

  test('matrix cell text meets WCAG AA on frames 2 to 7 and 9', async ({
    page,
  }) => {
    for (const n of [2, 3, 4, 5, 6, 7, 9]) {
      await gotoFrame(page, n)
      const contrast = await minCellContrast(page)
      expect(contrast, `frame ${n} contrast`).toBeGreaterThanOrEqual(4.5)
    }
  })

  test('the matrix scroll region stays inside the plate content box at 320 and 390', async ({
    page,
  }) => {
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 900 })
      await page.goto('/algorithms/softassign/explainer/')
      await waitHydrated(page)
      const contentRight = await page
        .locator('.plate--paper .p-2')
        .evaluate((el) => el.getBoundingClientRect().right)
      const scrollBox = await page.locator('.sa-matrix-scroll').boundingBox()
      expect(scrollBox!.x + scrollBox!.width).toBeLessThanOrEqual(
        contentRight + 1,
      )

      await page.locator('.sa-matrix-scroll').evaluate((el) => {
        el.scrollLeft = el.scrollWidth
      })
      const lastHeadBox = await page
        .locator('.sa-matrix thead th')
        .last()
        .boundingBox()
      const scrollBox2 = await page.locator('.sa-matrix-scroll').boundingBox()
      expect(lastHeadBox!.x + lastHeadBox!.width).toBeLessThanOrEqual(
        scrollBox2!.x + scrollBox2!.width + 1,
      )

      const offenders = await page.evaluate(() => {
        const content = document.querySelector('.plate--paper .p-2')!
        const contentRight = content.getBoundingClientRect().right
        const scroll = document.querySelector('.sa-matrix-scroll')
        const bad: string[] = []
        for (const el of content.querySelectorAll('*')) {
          if (scroll && scroll.contains(el)) continue
          if (el.getBoundingClientRect().right > contentRight + 1) {
            bad.push(`${el.tagName}.${el.className}`)
          }
        }
        return bad
      })
      expect(offenders, `${width}px overflow offenders`).toEqual([])
    }
  })
})

test.describe('mode selector and candidate inspection (task 4.7)', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/algorithms/softassign/explainer/')
    await waitHydrated(page)
  })

  test('the tie-break selector explains how changing returns to the tie', async ({
    page,
  }) => {
    await expect(page.locator('.sa-mode')).toHaveAttribute(
      'aria-describedby',
      'sa-mode-hint',
    )
    await expect(page.locator('#sa-mode-hint')).toHaveText(
      'Choose how C2 rounds. From rounding onward, changing this returns to the tie; use Step or Run to continue.',
    )
  })

  test('changing mode on Stage 5 pauses and returns to frame 8', async ({
    page,
  }) => {
    await gotoStage(page, 'Subtour Patching')
    await setMode(page, 'other')
    await expect(runBtn(page)).toHaveText('Run')
    await expect(page.locator('.sa-hint')).toHaveText('frame 8/14')
    await expect(page.locator('.sa-stage-label')).toContainText(
      'Hungarian Rounding',
    )
  })

  test('changing mode on Stage 2 keeps the frame, and switching back restores', async ({
    page,
  }) => {
    await gotoStage(page, 'Sinkhorn Relaxation')
    await setMode(page, 'other')
    await expect(page.locator('.sa-stage-label')).toContainText(
      'Sinkhorn Relaxation',
    )
    await expect(page.locator('.sa-hint')).toHaveText('frame 2/14')
    await setMode(page, 'scan')
    await expect(page.locator('.sa-hint')).toHaveText('frame 2/14')
  })

  test('activating swap(1,6) on frame 10 previews without moving the frame', async ({
    page,
  }) => {
    await gotoFrame(page, 10)
    await page.getByRole('button', { name: /swap\(1,6\)/ }).click()
    await expect(page.locator('.sa-preview')).toBeVisible()
    await expect(page.locator('.sa-preview-caption')).toContainText(
      'Preview on the cover before merge 1',
    )
    await expect(
      page.locator('.sa-preview-map line.sa-edge-added'),
    ).toHaveCount(2)
    await expect(page.locator('.sa-hint')).toHaveText('frame 10/14')
    await expect(page.locator('.sa-summary')).toContainText('Inspecting swap')
    await expect(page.locator('.sa-summary')).toContainText('swap(1,6)')
  })

  test('a non-default candidate previews its edges on the pre-merge cover (B8)', async ({
    page,
  }) => {
    const edgeStrings = (locator: import('@playwright/test').Locator) =>
      locator.evaluateAll((els) =>
        els
          .map((e) =>
            [
              e.getAttribute('x1'),
              e.getAttribute('y1'),
              e.getAttribute('x2'),
              e.getAttribute('y2'),
            ].join(','),
          )
          .sort(),
      )

    await setMode(page, 'other')
    // Frame 10 shows the pre-merge cover with no overlay: capture its full
    // directed edge set as the ground truth.
    await gotoFrame(page, 10)
    const coverEdges = await edgeStrings(page.locator('.sa-map line'))

    await gotoFrame(page, 11)
    const before = await edgeStrings(page.locator('.sa-map line'))
    // swap(3,7) is not the applied winner (swap(1,6) is) on other frame 11.
    await page.getByRole('button', { name: /swap\(3,7\)/ }).click()
    await expect(page.locator('.sa-preview-caption')).toContainText(
      'Preview on the cover before merge 1',
    )
    // Exact directed edges of swap(3,7): removed 3->5 and 7->6, added 3->6
    // and 7->5.
    const removed = await edgeStrings(
      page.locator('.sa-preview-map line.sa-edge-removed'),
    )
    const added = await edgeStrings(
      page.locator('.sa-preview-map line.sa-edge-added'),
    )
    const removedSet = ['186,212,86,198', '190,68,232,116']
    expect(removed).toEqual(removedSet)
    expect(added).toEqual(['186,212,232,116', '190,68,86,198'])

    // The ordinary preview edges (the pre-merge cover beneath the overlay)
    // must equal the frame-10 cover minus the two removed edges.
    const ordinary = await edgeStrings(
      page.locator(
        '.sa-preview-map line.sa-edge:not(.sa-edge-removed):not(.sa-edge-added)',
      ),
    )
    const expectedOrdinary = coverEdges.filter((e) => !removedSet.includes(e))
    expect(ordinary).toEqual(expectedOrdinary)

    // The post-merge main map edges are unchanged by inspection.
    const after = await edgeStrings(page.locator('.sa-map line'))
    expect(after).toEqual(before)
  })
})

test.describe('narrow viewport and candidate preview stability (task 4.7)', () => {
  test('the preview panel keeps the same height for the default and every row', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 900 })
    await page.goto('/algorithms/softassign/explainer/')
    await waitHydrated(page)
    await gotoFrame(page, 10)
    const heights: number[] = []
    heights.push((await page.locator('.sa-preview').boundingBox())!.height)
    for (const name of [
      /swap\(1,5\)/,
      /swap\(1,6\)/,
      /swap\(5,6\)/,
      /swap\(1,3\)/,
    ]) {
      await page.getByRole('button', { name }).first().click()
      heights.push((await page.locator('.sa-preview').boundingBox())!.height)
    }
    const first = heights[0]
    for (const h of heights) expect(h).toBeCloseTo(first, 1)
  })

  test('the candidate table labels horizontal scrolling and reaches Verdict at 320 and 390', async ({
    page,
  }) => {
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 900 })
      await page.goto('/algorithms/softassign/explainer/')
      await waitHydrated(page)
      await gotoFrame(page, 10)
      const hint = page.locator('.sa-candidates-hint')
      await expect(hint).toBeVisible()
      await expect(hint).toContainText('Scroll sideways')
      const region = page.locator('.sa-candidates')
      await expect(region).toHaveAttribute('role', 'region')
      await expect(region).toHaveAttribute(
        'aria-label',
        'Merge candidates, scrolls horizontally',
      )
      const scroll = await region.evaluate((el) => ({
        scrollWidth: el.scrollWidth,
        clientWidth: el.clientWidth,
      }))
      expect(scroll.scrollWidth).toBeGreaterThan(scroll.clientWidth)
      await region.evaluate((el) => {
        el.scrollLeft = el.scrollWidth
      })
      const regionBox = await region.boundingBox()
      const verdictBox = await page.locator('.sa-verdict').first().boundingBox()
      expect(verdictBox!.x).toBeGreaterThanOrEqual(regionBox!.x - 1)
      expect(verdictBox!.x + verdictBox!.width).toBeLessThanOrEqual(
        regionBox!.x + regionBox!.width + 1,
      )
    }
  })

  test('the candidate scroll region is keyboard focusable and arrow-scrollable', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 900 })
    await page.goto('/algorithms/softassign/explainer/')
    await waitHydrated(page)
    await gotoFrame(page, 10)
    const region = page.locator('.sa-candidates')
    await region.focus()
    await expect(region).toBeFocused()
    const before = await region.evaluate((el) => el.scrollLeft)
    await page.keyboard.press('ArrowRight')
    await page.waitForTimeout(100)
    const after = await region.evaluate((el) => el.scrollLeft)
    expect(after).toBeGreaterThan(before)
  })

  test('hover and tap keep candidate rows and controls stable at 320 and 390', async ({
    page,
  }) => {
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 900 })
      await page.goto('/algorithms/softassign/explainer/')
      await waitHydrated(page)
      await gotoFrame(page, 10)
      const row = page.getByRole('button', { name: /swap\(1,6\)/ })
      await row.scrollIntoViewIfNeeded()
      const before = await row.boundingBox()
      await row.hover()
      await expect(page.locator('.sa-preview')).toBeVisible()
      await page.waitForTimeout(250)
      const after = await row.boundingBox()
      expect(after!.x).toBeCloseTo(before!.x, 1)
      expect(after!.y).toBeCloseTo(before!.y, 1)
      await row.click()
      await expect(page.locator('.sa-preview')).toBeVisible()
      await expect(row).toHaveAttribute('aria-pressed', 'true')
    }
  })
})

test.describe('keyboard, reduced motion, and narrow layout (task 4.8)', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/algorithms/softassign/explainer/')
    await waitHydrated(page)
  })

  test('every control is keyboard operable', async ({ page }) => {
    for (const name of [
      'Permutation Matrix',
      'Sinkhorn Relaxation',
      'Annealing',
      'Hungarian Rounding',
      'Subtour Patching',
    ]) {
      await page
        .getByRole('button', { name: new RegExp(`\\. ${name}$`) })
        .focus()
      await page.keyboard.press('Enter')
      await expect(page.locator('.sa-stage-label')).toContainText(name)
    }
    await gotoStage(page, 'Subtour Patching')
    for (const name of [
      /swap\(1,5\)/,
      /swap\(1,6\)/,
      /swap\(5,6\)/,
      /swap\(1,3\)/,
    ]) {
      await page.getByRole('button', { name }).first().focus()
      await page.keyboard.press('Enter')
      await expect(page.locator('.sa-summary')).toContainText('Inspecting swap')
    }
    await backBtn(page).focus()
    await page.keyboard.press('Enter')
    await expect(page.locator('.sa-stage-label')).toContainText(
      'Hungarian Rounding',
    )
    await stepBtn(page).focus()
    await page.keyboard.press('Enter')
    await expect(page.locator('.sa-stage-label')).toContainText(
      'Subtour Patching',
    )
    await runBtn(page).focus()
    await page.keyboard.press('Enter')
    await expect(runBtn(page)).toHaveText('Pause')
    await resetBtn(page).focus()
    await page.keyboard.press('Enter')
    await expect(page.locator('.sa-stage-label')).toContainText(
      'Permutation Matrix',
    )
    // Radio options via keyboard.
    await page.getByRole('radio', { name: 'Other orientation of C2' }).focus()
    await page.keyboard.press('Space')
    await expect(
      page.getByRole('radio', { name: 'Other orientation of C2' }),
    ).toBeChecked()
  })

  test('reduced motion Run jumps to frame 14', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await runBtn(page).click()
    await expect(page.locator('.sa-hint')).toHaveText('frame 14/14')
  })

  test('320px and 390px have no horizontal page scroll and controls fit in view', async ({
    page,
  }) => {
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 900 })
      await page.goto('/algorithms/softassign/explainer/')
      await waitHydrated(page)
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1,
      )
      expect(overflow, `${width}px overflows`).toBe(false)
      await gotoStage(page, 'Subtour Patching')
      const targets = [
        ...(await page
          .getByRole('button', { name: /Back|Step|Run|Pause|Reset/ })
          .all()),
        ...(await page.locator('.sa-stage-btn').all()),
        ...(await page.locator('.sa-mode-option').all()),
        ...(await page.getByRole('button', { name: /swap\(/ }).all()),
      ]
      expect(targets.length).toBeGreaterThan(0)
      for (const t of targets) {
        await t.evaluate((el) =>
          el.scrollIntoView({ block: 'center', inline: 'nearest' }),
        )
        const box = await t.boundingBox()
        expect(box!.width).toBeGreaterThanOrEqual(44)
        expect(box!.height).toBeGreaterThanOrEqual(44)
        await expect(t).toBeInViewport({ ratio: 1 })
      }
    }
  })

  test('the matrix scroll region is keyboard focusable and arrow-scrollable', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 900 })
    await page.goto('/algorithms/softassign/explainer/')
    await waitHydrated(page)
    const region = page.locator('.sa-matrix-scroll')
    await region.focus()
    await expect(region).toBeFocused()
    const before = await region.evaluate((el) => el.scrollLeft)
    await page.keyboard.press('ArrowRight')
    await page.waitForTimeout(100)
    const after = await region.evaluate((el) => el.scrollLeft)
    expect(after).toBeGreaterThan(before)
  })
})

test.describe('Softassign explainer discoverability', () => {
  test('docs page links to the explainer', async ({ page }) => {
    await page.goto('/algorithms/softassign/')
    const cta = page.getByRole('link', { name: /Open interactive explainer/ })
    await expect(cta).toHaveAttribute(
      'href',
      '/algorithms/softassign/explainer/',
    )
  })

  test('the algorithms index lists the explainer', async ({ page }) => {
    await page.goto('/algorithms/')
    const row = page.getByRole('row').filter({ hasText: 'Softassign' })
    await expect(
      row.getByRole('link', {
        name: /Open interactive explainer for Softassign/,
      }),
    ).toBeVisible()
  })
})

test.describe('build-review regression coverage (task 5.3)', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/algorithms/softassign/explainer/')
    await waitHydrated(page)
  })

  test('arrowhead markers point before the destination city (B1)', async ({
    page,
  }) => {
    // Frame 1 draws the directed input tour.
    await expect(page.locator('.sa-map line.sa-edge').first()).toHaveAttribute(
      'marker-end',
      /sa-arw-/,
    )
    const d = await page.locator('#sa-arw-ink path').getAttribute('d')
    const nums = d!.match(/-?\d+(\.\d+)?/g)!.map(Number)
    const xs = [nums[0], nums[2], nums[4]]
    // The pointed tip is the vertex closest to the anchor at x = 0; it must be
    // negative (before the destination) and the base must be further back.
    const tipX = Math.max(...xs)
    const baseX = Math.min(...xs)
    expect(tipX).toBeLessThan(0)
    expect(baseX).toBeLessThan(tipX)
  })

  test('the mode table fits the content box in both modes at 320 and 390 (B2)', async ({
    page,
  }) => {
    for (const width of [320, 390]) {
      for (const mode of ['scan', 'other'] as const) {
        await page.setViewportSize({ width, height: 900 })
        await page.goto('/algorithms/softassign/explainer/')
        await waitHydrated(page)
        if (mode === 'other') await setMode(page, 'other')
        await gotoFrame(page, 14)
        const contentRight = await contentBoxRight(page)
        const tableBox = await page.locator('.sa-mode-table').boundingBox()
        expect(tableBox!.x + tableBox!.width).toBeLessThanOrEqual(
          contentRight + 1,
        )
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth > window.innerWidth + 1,
        )
        expect(overflow, `${width}px ${mode} overflows`).toBe(false)
      }
    }
  })

  test('each candidate row has five real cells under five headers (B3)', async ({
    page,
  }) => {
    await gotoFrame(page, 10)
    await expect(page.locator('.sa-cand-table thead th')).toHaveCount(5)
    await expect(page.locator('.sa-cand-table tbody tr')).toHaveCount(4)
    for (let i = 0; i < 4; i++) {
      await expect(
        page.locator('.sa-cand-table tbody tr').nth(i).locator('td'),
      ).toHaveCount(5)
    }
    // The swap cell holds a native button with a pressed state and a
    // descriptive accessible name.
    const btn = page.getByRole('button', { name: /swap\(1,5\)/ }).first()
    await expect(btn).toBeVisible()
    await expect(btn).toHaveAttribute('aria-pressed', 'false')
  })

  test('frame 1 labels the matrix P, not M (B4)', async ({ page }) => {
    await expect(page.locator('.sa-statgrid')).toContainText('max P')
    await expect(page.locator('.sa-statgrid')).not.toContainText('max M')
    await expect(page.locator('.sa-matrix-scroll')).toHaveAttribute(
      'aria-label',
      'Matrix P, scrolls horizontally',
    )
  })

  test('map labels never overlap on candidate/applied frames (B6)', async ({
    page,
  }) => {
    for (const mode of ['scan', 'other'] as const) {
      if (mode === 'other') await setMode(page, 'other')
      for (const n of [10, 11, 12, 13]) {
        await gotoFrame(page, n)
        const boxes = await page.locator('.sa-map text').evaluateAll((els) =>
          els.map((e) => {
            const r = e.getBBox()
            return {
              t: e.textContent,
              x: r.x,
              y: r.y,
              w: r.width,
              h: r.height,
            }
          }),
        )
        for (let i = 0; i < boxes.length; i++) {
          for (let j = i + 1; j < boxes.length; j++) {
            const a = boxes[i]
            const b = boxes[j]
            const overlap = !(
              a.x + a.w <= b.x ||
              b.x + b.w <= a.x ||
              a.y + a.h <= b.y ||
              b.y + b.h <= a.y
            )
            expect(
              overlap,
              `labels "${a.t}" and "${b.t}" overlap on frame ${n} (${mode})`,
            ).toBe(false)
          }
        }
      }
    }
  })

  test('the current mode-table row shows every field exactly in both modes (B8)', async ({
    page,
  }) => {
    const cases = [
      {
        mode: 'scan' as const,
        tieBreak: 'Solver scan order',
        c2: '3 -> 4 -> 5',
        final: '636.2',
        gap: '0.0, 0.0%',
      },
      {
        mode: 'other' as const,
        tieBreak: 'Other orientation of C2',
        c2: '3 -> 5 -> 4',
        final: '687.7',
        gap: '+51.6, +8.1%',
      },
    ]
    for (const c of cases) {
      if (c.mode === 'other') await setMode(page, 'other')
      else await setMode(page, 'scan')
      await gotoFrame(page, 14)
      const row = page.locator('.sa-mode-table tbody tr.sa-current')
      await expect(row.locator('td').nth(0)).toContainText(c.tieBreak)
      await expect(row.locator('td').nth(1)).toHaveText(c.c2)
      await expect(row.locator('td').nth(2)).toHaveText('589.9')
      await expect(row.locator('td').nth(3)).toHaveText('2')
      await expect(row.locator('td').nth(4)).toHaveText(c.final)
      await expect(row.locator('td').nth(5)).toHaveText(c.gap)
    }
  })

  test('statistics report cycles and merges by exact cell (B9)', async ({
    page,
  }) => {
    const stat = (label: string) =>
      page.locator(`.sa-statcell[data-label="${label}"] .sa-statvalue`)
    await gotoFrame(page, 10)
    await expect(stat('cycles')).toHaveText('3')
    await expect(stat('merges')).toHaveText('0')
    await expect(stat('cost (cover)')).toHaveText('589.9')
    await gotoFrame(page, 11)
    await expect(stat('cycles')).toHaveText('2')
    await expect(stat('merges')).toHaveText('1')
    await expect(stat('cost (merged)')).toHaveText('692.7')
    await gotoFrame(page, 13)
    await expect(stat('cycles')).toHaveText('1')
    await expect(stat('merges')).toHaveText('2')
  })

  test('matrix contrast meets AA at the default and 320px widths (B10)', async ({
    page,
  }) => {
    for (const width of [1280, 320]) {
      await page.setViewportSize({ width, height: 900 })
      await page.goto('/algorithms/softassign/explainer/')
      await waitHydrated(page)
      for (const n of [2, 3, 4, 5, 6, 7, 9]) {
        await gotoFrame(page, n)
        const contrast = await minCellContrast(page)
        expect(contrast, `frame ${n} @${width}px`).toBeGreaterThanOrEqual(4.5)
      }
    }
  })

  test('tie and chosen cells expose their highlight as accessible text (B4)', async ({
    page,
  }) => {
    await gotoFrame(page, 8)
    const tieCell = page.locator('.sa-matrix td.sa-tie').first()
    await expect(tieCell).toHaveAttribute('aria-label', /tied/)
    await gotoFrame(page, 9)
    const chosenCell = page.locator('.sa-matrix td.sa-succ').first()
    await expect(chosenCell).toHaveAttribute('aria-label', /chosen/)
  })

  test('balanced column sums carry the balanced word like row sums (B5)', async ({
    page,
  }) => {
    // Frame 3 (column pass) has every column sum at 1.000.
    await gotoFrame(page, 3)
    const colSumCell = page
      .locator('.sa-matrix tfoot td.sa-sum.sa-balanced')
      .first()
    await expect(colSumCell).toContainText('balanced')
  })

  test('chosen cells carry a contrasting inner ring for dark bands (B6)', async ({
    page,
  }) => {
    await gotoFrame(page, 9)
    const succ = page.locator('.sa-matrix td.sa-succ').first()
    const shadow = await succ.evaluate((el) => getComputedStyle(el).boxShadow)
    expect(shadow).not.toBe('none')
  })

  test('cycle identities survive merges on the map (B3)', async ({ page }) => {
    // Scan: after merge 1 the merged cycle is C1+C2 and the surviving pair is C3.
    await gotoFrame(page, 11)
    await expect(page.locator('.sa-map .sa-cycle-label')).toHaveText([
      'C1+C2',
      'C3',
    ])
    // The surviving C3 edge 6->7 keeps its dash style.
    const c3Edge = page.locator('.sa-map line.sa-edge-dash').first()
    await expect(c3Edge).toHaveCount(1)

    // Other: merge 1 merges C1 with C3, keeping C2 whole.
    await setMode(page, 'other')
    await gotoFrame(page, 11)
    await expect(page.locator('.sa-map .sa-cycle-label')).toHaveText([
      'C1+C3',
      'C2',
    ])
  })

  test('inspecting a non-default row draws its exact directed preview edges (B8)', async ({
    page,
  }) => {
    await gotoFrame(page, 10)
    // scan frame 10: swap(1,6) is a non-cheapest row; its added edges are
    // 1->7 and 6->2.
    await page.getByRole('button', { name: /swap\(1,6\)/ }).click()
    const added = await page
      .locator('.sa-preview-map line.sa-edge-added')
      .evaluateAll((els) =>
        els
          .map((e) =>
            [
              e.getAttribute('x1'),
              e.getAttribute('y1'),
              e.getAttribute('x2'),
              e.getAttribute('y2'),
            ].join(','),
          )
          .sort(),
      )
    expect(added).toContain('108,42,186,212')
    expect(added).toContain('86,198,80,108')
  })

  test('the preview panel height is constant on merge 2 at 320px (B5)', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 900 })
    await page.goto('/algorithms/softassign/explainer/')
    await waitHydrated(page)
    await gotoFrame(page, 12)
    const heights: number[] = []
    heights.push((await page.locator('.sa-preview').boundingBox())!.height)
    for (const name of [
      /swap\(5,6\)/,
      /swap\(5,7\)/,
      /swap\(1,7\)/,
      /swap\(2,6\)/,
    ]) {
      await page.getByRole('button', { name }).first().click()
      heights.push((await page.locator('.sa-preview').boundingBox())!.height)
    }
    const first = heights[0]
    for (const h of heights) expect(h).toBeCloseTo(first, 1)
  })

  test('a stage jump focuses the heading with the new stage text (B7)', async ({
    page,
  }) => {
    await page.getByRole('button', { name: /4\. Hungarian Rounding/ }).click()
    await expect(page.locator('.sa-stage-label')).toBeFocused()
    await expect(page.locator('.sa-stage-label')).toHaveText(
      'Stage 4: Hungarian Rounding',
    )
  })

  test('stepping after inspecting a row resets the preview to the default (B7)', async ({
    page,
  }) => {
    await gotoFrame(page, 10)
    await page.getByRole('button', { name: /swap\(1,6\)/ }).click()
    await expect(page.locator('.sa-summary')).toContainText('Inspecting swap')
    await stepBtn(page).click()
    await expect(page.locator('.sa-summary')).not.toContainText(
      'Inspecting swap',
    )
    await expect(page.locator('.sa-hint')).toHaveText('frame 11/14')
  })

  test('frame transition never renders a stale candidate (N5)', async ({
    page,
  }) => {
    await gotoFrame(page, 11)
    // Pin swap(1,6), which is row index 1 on frame 11's candidate list.
    await page.getByRole('button', { name: /swap\(1,6\)/ }).click()
    await expect(page.locator('.sa-summary')).toContainText('swap(1,6)')

    // Capture every summary mutation during the step, so a transient stale
    // render is observed even if it is cleared a few milliseconds later.
    await page.evaluate(() => {
      ;(window as unknown as { __summaryTexts: string[] }).__summaryTexts = []
      const el = document.querySelector('.sa-summary')!
      const obs = new MutationObserver(() => {
        ;(
          window as unknown as { __summaryTexts: string[] }
        ).__summaryTexts.push(el.textContent ?? '')
      })
      obs.observe(el, {
        childList: true,
        characterData: true,
        subtree: true,
      })
    })
    await stepBtn(page).click()
    await expect(page.locator('.sa-hint')).toHaveText('frame 12/14')
    const texts = await page.evaluate(
      () => (window as unknown as { __summaryTexts: string[] }).__summaryTexts,
    )
    for (const t of texts) {
      expect(t).not.toContain('swap(5,7)')
      expect(t).not.toContain('Inspecting swap')
    }
  })

  test('stage-jump focusin observes the new heading text (B7/B8)', async ({
    page,
  }) => {
    await page.evaluate(() => {
      ;(window as unknown as { __focusText: string[] }).__focusText = []
      document.addEventListener('focusin', (e) => {
        const t = e.target as HTMLElement
        if (t.classList && t.classList.contains('sa-stage-label')) {
          ;(window as unknown as { __focusText: string[] }).__focusText.push(
            t.textContent ?? '',
          )
        }
      })
    })
    await page.getByRole('button', { name: /4\. Hungarian Rounding/ }).click()
    await expect(page.locator('.sa-stage-label')).toBeFocused()
    const text = await page.evaluate(
      () => (window as unknown as { __focusText: string[] }).__focusText,
    )
    expect(text).toContain('Stage 4: Hungarian Rounding')
  })

  test('keyboard activation supersedes a stale stationary hover (B7 seq 1)', async ({
    page,
  }) => {
    await gotoFrame(page, 10)
    const rowA = page.getByRole('button', { name: /swap\(1,5\)/ })
    const rowB = page.getByRole('button', { name: /swap\(1,6\)/ })
    // Click A (pointer stays stationary over A), then Tab to B and Enter.
    await rowA.click()
    await page.keyboard.press('Tab')
    await page.keyboard.press('Enter')
    await expect(rowB).toBeFocused()
    await expect(rowB).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('.sa-preview-arith')).toContainText('+104.57')
    await expect(page.locator('.sa-summary')).toContainText('swap(1,6)')
    // Preview directed edges are those of swap(1,6): added 1->7 and 6->2.
    const added = await page
      .locator('.sa-preview-map line.sa-edge-added')
      .evaluateAll((els) =>
        els
          .map((e) =>
            [
              e.getAttribute('x1'),
              e.getAttribute('y1'),
              e.getAttribute('x2'),
              e.getAttribute('y2'),
            ].join(','),
          )
          .sort(),
      )
    expect(added).toContain('108,42,186,212')
    expect(added).toContain('86,198,80,108')
  })

  test('focus then hover then leave restores the focused row (B7 seq 2)', async ({
    page,
  }) => {
    await gotoFrame(page, 10)
    const rowB = page.getByRole('button', { name: /swap\(1,6\)/ })
    const rowC = page.getByRole('button', { name: /swap\(5,6\)/ })
    await rowB.focus()
    await rowC.hover()
    await expect(page.locator('.sa-preview-arith')).toContainText('+108.18')
    await page.mouse.move(4, 4)
    await expect(page.locator('.sa-preview-arith')).toContainText('+104.57')
  })

  test('pin then focus then hover then leave restores the focused row (B7 seq 3)', async ({
    page,
  }) => {
    await gotoFrame(page, 10)
    const rowA = page.getByRole('button', { name: /swap\(1,5\)/ })
    const rowB = page.getByRole('button', { name: /swap\(1,6\)/ })
    const rowC = page.getByRole('button', { name: /swap\(5,6\)/ })
    await rowA.click()
    await rowB.focus()
    await rowC.hover()
    await expect(page.locator('.sa-preview-arith')).toContainText('+108.18')
    await page.mouse.move(4, 4)
    await expect(page.locator('.sa-preview-arith')).toContainText('+104.57')
  })

  test('arrowhead markers resolve with the tip -6 units before destination (B8)', async ({
    page,
  }) => {
    await gotoFrame(page, 10)
    const ids = [
      'sa-arw-ink',
      'sa-arw-accent',
      'sa-arw-positive',
      'sa-arw-negative',
    ]
    // Resolve the marker ids actually referenced by rendered lines on both maps.
    const usedIds = await page.evaluate(() => {
      const used = new Set<string>()
      for (const line of document.querySelectorAll(
        '.sa-map line, .sa-preview-map line',
      )) {
        const me = line.getAttribute('marker-end')
        if (me) used.add(me.replace(/^url\(#/, '').replace(/\)$/, ''))
      }
      return [...used]
    })
    for (const id of ids) {
      const info = await page.evaluate((markerId) => {
        const marker = document.getElementById(markerId)
        if (!marker) return null
        const refX = parseFloat(marker.getAttribute('refX') ?? '0')
        const refY = parseFloat(marker.getAttribute('refY') ?? '0')
        const viewBox = (marker.getAttribute('viewBox') ?? '').trim()
        const units = marker.getAttribute('markerUnits') ?? ''
        const orient = marker.getAttribute('orient') ?? ''
        const markerWidth = parseFloat(
          marker.getAttribute('markerWidth') ?? '0',
        )
        const markerHeight = parseFloat(
          marker.getAttribute('markerHeight') ?? '0',
        )
        const vb = viewBox.split(/\s+/).map(Number)
        const vbWidth = vb[2]
        const vbHeight = vb[3]
        const d = marker.querySelector('path')?.getAttribute('d') ?? ''
        const nums = d.match(/-?\d+(\.\d+)?/g)?.map(Number) ?? []
        const xs = [nums[0], nums[2], nums[4]]
        const tipX = Math.max(...xs) // pointed vertex, closest to the anchor
        const baseX = Math.min(...xs)
        return {
          refX,
          refY,
          viewBox,
          units,
          orient,
          markerWidth,
          markerHeight,
          vbWidth,
          vbHeight,
          tipX,
          baseX,
        }
      }, id)
      expect(info, `${id} marker`).not.toBeNull()
      expect(info!.units).toBe('userSpaceOnUse')
      expect(info!.orient).toBe('auto')
      // The marker viewport must map the viewBox at unit scale (markerWidth
      // equals viewBox width), so the path-coordinate displacement equals the
      // effective user-unit displacement.
      expect(info!.markerWidth, `${id} markerWidth`).toBe(info!.vbWidth)
      expect(info!.markerHeight, `${id} markerHeight`).toBe(info!.vbHeight)
      // Effective signed displacement: the tip must sit 6 user units before
      // the destination anchor (negative x in the path coordinate system).
      expect(info!.tipX - info!.refX, `${id} tip displacement`).toBe(-6)
      expect(info!.baseX).toBeLessThan(info!.tipX)
    }
    // Every rendered directed line references one of the four markers.
    expect(usedIds.length).toBeGreaterThan(0)
    for (const id of usedIds) expect(ids).toContain(id)
    // Both maps carry directed edges.
    await expect(page.locator('.sa-map line[marker-end]').first()).toHaveCount(
      1,
    )
    await page.getByRole('button', { name: /swap\(1,6\)/ }).click()
    await expect(
      page.locator('.sa-preview-map line[marker-end]').first(),
    ).toHaveCount(1)
  })

  test('preview map labels never overlap an inspected non-default candidate (B8)', async ({
    page,
  }) => {
    await gotoFrame(page, 10)
    await page.getByRole('button', { name: /swap\(1,6\)/ }).click()
    const boxes = await page
      .locator('.sa-preview-map text')
      .evaluateAll((els) =>
        els.map((e) => {
          const r = e.getBBox()
          return { t: e.textContent, x: r.x, y: r.y, w: r.width, h: r.height }
        }),
      )
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i]
        const b = boxes[j]
        const overlap = !(
          a.x + a.w <= b.x ||
          b.x + b.w <= a.x ||
          a.y + a.h <= b.y ||
          b.y + b.h <= a.y
        )
        expect(overlap, `preview "${a.t}" and "${b.t}" overlap`).toBe(false)
      }
    }
  })

  test('matrix width stays near the target with balanced column sums (N2)', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 900 })
    await gotoFrame(page, 3)
    const w = await page
      .locator('.sa-matrix')
      .evaluate((el) => el.getBoundingClientRect().width)
    expect(w).toBeLessThan(500)
  })
})

test.describe('Softassign candidate touch interaction (B8)', () => {
  test.use({ hasTouch: true })

  test('tap activates a candidate without moving rows or controls (B8)', async ({
    page,
  }) => {
    for (const width of [320, 390]) {
      for (const frameN of [10, 11]) {
        await page.setViewportSize({ width, height: 900 })
        await page.goto('/algorithms/softassign/explainer/')
        await waitHydrated(page)
        await gotoFrame(page, frameN)

        const row = page.getByRole('button', { name: /swap\(1,6\)/ })
        const step = page.getByRole('button', { name: 'Step', exact: true })
        const run = page.getByRole('button', { name: /^(Run|Pause)$/ })
        const panel = page.locator('.sa-preview')

        // Capture scroll-normalized geometry BEFORE the interaction.
        const rowBefore = await normBox(page, row)
        const stepBefore = await normBox(page, step)
        const runBefore = await normBox(page, run)
        const panelBefore = await panel.boundingBox()

        await row.tap()
        await expect(row).toHaveAttribute('aria-pressed', 'true')
        await expect(page.locator('.sa-summary')).toContainText('swap(1,6)')

        // Geometry must not shift when the preview appears.
        const rowAfter = await normBox(page, row)
        const stepAfter = await normBox(page, step)
        const runAfter = await normBox(page, run)
        const panelAfter = await panel.boundingBox()
        expect(rowAfter.x, `row x @${width} f${frameN}`).toBeCloseTo(
          rowBefore.x,
          1,
        )
        expect(rowAfter.y, `row y @${width} f${frameN}`).toBeCloseTo(
          rowBefore.y,
          1,
        )
        expect(stepAfter.x, `step x @${width} f${frameN}`).toBeCloseTo(
          stepBefore.x,
          1,
        )
        expect(stepAfter.y, `step y @${width} f${frameN}`).toBeCloseTo(
          stepBefore.y,
          1,
        )
        expect(runAfter.x, `run x @${width} f${frameN}`).toBeCloseTo(
          runBefore.x,
          1,
        )
        expect(runAfter.y, `run y @${width} f${frameN}`).toBeCloseTo(
          runBefore.y,
          1,
        )
        expect(panelAfter!.height).toBeCloseTo(panelBefore!.height, 1)
      }
    }
  })
})
