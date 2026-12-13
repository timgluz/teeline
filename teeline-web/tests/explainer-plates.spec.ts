import { expect, test, type Page } from '@playwright/test'

import { EXPLAINER_IDS } from '../src/explainers/registry'

async function renderedContrast(page: Page, selector: string): Promise<number> {
  return page.evaluate((target) => {
    const element = document.querySelector(target)
    if (!element) throw new Error(`Missing element: ${target}`)
    const style = getComputedStyle(element)
    const parse = (value: string): [number, number, number] => {
      const match = value.match(/rgba?\(([^)]+)\)/)
      if (!match) throw new Error(`Not an rgb colour: ${value}`)
      return match[1]
        .split(',')
        .slice(0, 3)
        .map((part) => Number(part.trim())) as [number, number, number]
    }
    const luminance = ([r, g, b]: [number, number, number]): number => {
      const channel = (value: number): number => {
        const normalized = value / 255
        return normalized <= 0.04045
          ? normalized / 12.92
          : ((normalized + 0.055) / 1.055) ** 2.4
      }
      return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
    }
    let backgroundValue = style.backgroundColor
    let ancestor = element.parentElement
    while (
      (backgroundValue === 'rgba(0, 0, 0, 0)' ||
        backgroundValue === 'transparent') &&
      ancestor
    ) {
      backgroundValue = getComputedStyle(ancestor).backgroundColor
      ancestor = ancestor.parentElement
    }
    const background = parse(backgroundValue)
    const foreground = parse(style.color)
    const [light, dark] = [luminance(background), luminance(foreground)].sort(
      (a, b) => b - a,
    )
    return (light + 0.05) / (dark + 0.05)
  }, selector)
}

test.describe('explainer field plates', () => {
  test('every explainer has one H1 and stays inside the document at 390px', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    for (const id of EXPLAINER_IDS) {
      await page.goto(`/algorithms/${id}/explainer/`)
      await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1)
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1,
      )
      expect(overflow, `${id} explainer overflows at 390px`).toBe(false)
    }
  })

  test('paper plate text meets AA', async ({ page }) => {
    await page.goto('/algorithms/2opt/explainer/')
    expect(
      await renderedContrast(page, '.plate--paper figcaption'),
    ).toBeGreaterThanOrEqual(4.5)
  })
})
