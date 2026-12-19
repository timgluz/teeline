import { test, expect } from '@playwright/test'

test.describe('Temml math rendering', () => {
  test('Softassign renders callout and caption math as MathML', async ({
    page,
  }) => {
    await page.goto('/algorithms/softassign/explainer/')
    await page.locator('.softassign-root').scrollIntoViewIfNeeded()
    await expect(page.locator('.sa-callout math')).not.toHaveCount(0)
    const text = await page.locator('.sa-callout').innerText()
    expect(text).not.toContain('M_C2')
  })

  test('Fourier renders curve formula and mode labels as MathML', async ({
    page,
  }) => {
    await page.goto('/algorithms/fourier/explainer/')
    await page.locator('.fx-root').scrollIntoViewIfNeeded()
    await expect(page.locator('.fx-sub math')).not.toHaveCount(0)
    await expect(page.locator('.fx-prose math')).not.toHaveCount(0)
    await expect(page.locator('.fx-footer math')).not.toHaveCount(0)
    const text = await page.locator('.fx-sub').innerText()
    expect(text).not.toContain('c_k')
    expect(text).not.toContain('^{')
  })

  test('POPMUSIC renders its 2^R state count as MathML', async ({ page }) => {
    await page.goto('/algorithms/popmusic/explainer/')
    await page.locator('.pm-root').scrollIntoViewIfNeeded()
    await expect(page.locator('.pm-r-note math')).toHaveCount(4)
    const text = await page.locator('.pm-r-note').innerText()
    expect(text).not.toContain('2^')
    await expect(async () => {
      await page.getByRole('button', { name: /2\. Pin and Cut/ }).click()
      await expect(page.locator('.pm-stage-label')).toHaveText('Pin and Cut', {
        timeout: 1000,
      })
    }).toPass({ timeout: 15_000 })
    const summary = await page.locator('.pm-summary').innerText()
    expect(summary).not.toContain('$')
    expect(summary).not.toContain('\\')
    expect(summary).toContain('2^4')
  })

  test('BHK renders its DP recurrence as MathML', async ({ page }) => {
    await page.goto('/algorithms/bhk/explainer/')
    await page.locator('.bhk-root').scrollIntoViewIfNeeded()
    await expect(page.locator('.bhk-footer math')).not.toHaveCount(0)
    const text = await page.locator('.bhk-footer').innerText()
    expect(text).not.toContain('min_j')
  })

  test('GLS renders callout formulas as MathML', async ({ page }) => {
    await page.goto('/algorithms/gls/explainer/')
    await page.locator('.gls-root').scrollIntoViewIfNeeded()
    await expect(page.locator('.gls-callout math')).not.toHaveCount(0)
    const text = await page.locator('.gls-callout').innerText()
    expect(text).not.toContain('lambda')
    expect(text).not.toContain('Delta')
  })

  test('Algorithm docs render prose math as MathML', async ({ page }) => {
    for (const slug of ['aco', 'fourier', 'popmusic', 'softassign', 'som']) {
      await page.goto(`/algorithms/${slug}/`)
      await expect(page.locator('.prose-dark math')).not.toHaveCount(0)
    }
  })
})
