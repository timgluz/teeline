import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { expect, test, type Page } from '@playwright/test'

const INDEX = JSON.stringify({
  schema_version: 2,
  generated_at: '2026-10-11T11:00:18Z',
  tier: 'a',
  budgets: {
    constructive: { seconds: 30, agreed: false },
    exact: { seconds: 60, agreed: false },
    local: { seconds: 300, agreed: false },
    meta: { seconds: 300, agreed: true },
    utility: { seconds: 60, agreed: false },
  },
  solvers: [],
  problems: [],
})

const shard = readFileSync(
  fileURLToPath(
    new URL('../src/lib/__fixtures__/problem-berlin52.json', import.meta.url),
  ),
  'utf8',
)

async function routeBenchmarks(page: Page): Promise<void> {
  await page.route('**/bench/v2/index.json', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: INDEX,
    }),
  )
  await page.route('**/bench/v2/problems/*.json', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: shard,
    }),
  )
}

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

test.describe('Night atlas design system', () => {
  test('skip link is the first focusable control and targets main', async ({
    page,
  }) => {
    await page.goto('/')
    const skip = page.getByRole('link', { name: 'Skip to content' })
    await expect(skip).toHaveAttribute('href', '#main')
    await page.keyboard.press('Tab')
    await expect(skip).toBeFocused()
    await expect(skip).toBeVisible()
  })

  test('navigation marks the current destination', async ({ page }) => {
    const nav = page.getByRole('navigation', { name: 'Site navigation' })

    await page.goto('/algorithms/')
    const exact = nav.locator('a[aria-current="page"]')
    await expect(exact).toHaveText('Algorithms')
    await expect(exact).toHaveAttribute('href', '/algorithms/')

    await page.goto('/algorithms/2opt/')
    const section = nav.locator('a[aria-current="true"]')
    await expect(section).toHaveText('Algorithms')
    await expect(section).toHaveAttribute('href', '/algorithms/')
  })

  test('mobile menu opens, closes with Escape and returns focus', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/')
    const toggle = page.getByRole('button', { name: 'Toggle menu' })
    const menu = page.locator('#topbar-menu')
    await toggle.click()
    await expect(menu).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(menu).toBeHidden()
    await expect(toggle).toBeFocused()
  })

  test('every public route has one H1 and the shared footer', async ({
    page,
  }) => {
    const routes = [
      '/',
      '/algorithms/',
      '/algorithms/2opt/',
      '/problems/',
      '/problems/berlin52/',
      '/solve/',
      '/blog/',
      '/tsp/',
      '/webmcp/',
      '/api-key/',
      '/profile/',
      '/uploads/',
    ]
    for (const route of routes) {
      await page.goto(route)
      await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1)
      await expect(page.getByRole('contentinfo')).toHaveCount(1)
      await expect(page.getByRole('contentinfo')).not.toContainText('v0.2.1')
    }
  })

  test('hero motion has a pause control and reduced motion starts static', async ({
    page,
  }) => {
    await page.goto('/')
    const pause = page.getByRole('button', { name: 'Pause the live tour' })
    await pause.click()
    const resume = page.getByRole('button', { name: 'Resume the live tour' })
    await expect(resume).toBeVisible()
    await resume.click()
    await expect(
      page.getByRole('button', { name: 'Pause the live tour' }),
    ).toBeVisible()

    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.reload()
    await expect(
      page.getByRole('button', { name: 'Resume the live tour' }),
    ).toBeVisible()
    await expect(page.locator('#hero-solve-status')).toHaveText('solved')
  })

  test('benchmark points are keyboard focusable and the table mirrors them', async ({
    page,
  }) => {
    await routeBenchmarks(page)
    await page.goto('/')
    const section = page.locator('#benchmarks')
    await section.scrollIntoViewIfNeeded()
    await expect(section.locator('svg[role="img"]')).toBeVisible()

    const point = section
      .locator('svg[role="img"] circle[tabindex="0"]')
      .first()
    await point.focus()
    await expect(page.getByRole('tooltip')).toBeVisible()

    await section.getByRole('button', { name: 'Show data table' }).click()
    const table = section.locator('#benchmark-data-table table')
    await expect(table).toBeVisible()
    await expect(table.locator('tbody tr').first()).toBeVisible()
  })

  test('no public page overflows horizontally at 320 and 390', async ({
    page,
  }) => {
    const routes = ['/', '/algorithms/', '/problems/', '/solve/', '/blog/']
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 800 })
      for (const route of routes) {
        await page.goto(route)
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth > window.innerWidth + 1,
        )
        expect(overflow, `${route} overflows at ${width}px`).toBe(false)
      }
    }
  })

  test('public pages have no empty links or dead in-page anchors', async ({
    page,
  }) => {
    const routes = [
      '/',
      '/algorithms/',
      '/problems/',
      '/solve/',
      '/blog/',
      '/tsp/',
      '/webmcp/',
      '/api-key/',
      '/profile/',
      '/uploads/',
    ]
    for (const route of routes) {
      await page.goto(route)
      const links = await page
        .locator('a[href]')
        .evaluateAll((anchors) =>
          anchors.map((anchor) => anchor.getAttribute('href') ?? ''),
        )
      for (const href of links) {
        expect(href, `${route} has an empty link`).not.toBe('')
        expect(href, `${route} has a placeholder link`).not.toBe('#')
        if (href.startsWith('#')) {
          await expect(page.locator(href)).toHaveCount(1)
        }
      }
    }
  })

  test('primary text, dim text and primary action meet AA', async ({
    page,
  }) => {
    await page.goto('/')
    expect(await renderedContrast(page, 'h1')).toBeGreaterThanOrEqual(4.5)
    expect(
      await renderedContrast(page, 'main p.text-text-dim'),
    ).toBeGreaterThanOrEqual(4.5)
    expect(
      await renderedContrast(page, 'a.btn--primary'),
    ).toBeGreaterThanOrEqual(4.5)
  })
})
