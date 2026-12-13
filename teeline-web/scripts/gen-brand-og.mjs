#!/usr/bin/env node
// Render the default social card on the Night atlas palette.
//
// Run: node scripts/gen-brand-og.mjs
// Writes public/og-image.png at the 540x630 size BaseLayout declares.
// The card is generated from source so a future palette change is one command,
// not a hand-edited PNG.

import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'

const WIDTH = 540
const HEIGHT = 630
const out = fileURLToPath(new URL('../public/og-image.png', import.meta.url))
const fraunces = fileURLToPath(
  new URL(
    '../node_modules/@fontsource-variable/fraunces/files/fraunces-latin-wght-normal.woff2',
    import.meta.url,
  ),
)
if (!existsSync(fraunces)) throw new Error(`Missing Fraunces font: ${fraunces}`)
const frauncesData = readFileSync(fraunces).toString('base64')

const dots = [
  [30, 130],
  [42, 112],
  [54, 114],
  [62, 120],
  [65, 121],
  [75, 132],
  [57, 92],
  [36, 78],
  [10, 77],
  [97, 85],
  [117, 121],
  [67, 158],
  [41, 161],
  [86, 187],
]
const route = `M${dots.map(([x, y]) => `${x} ${y}`).join(' L')} Z`

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<style>
  @font-face {
    font-family: 'Fraunces';
    src: url('data:font/woff2;base64,${frauncesData}') format('woff2-variations');
    font-weight: 100 900;
  }
  * { box-sizing: border-box; }
  html, body { margin: 0; width: ${WIDTH}px; height: ${HEIGHT}px; }
  body {
    background: #0C100E;
    color: #F0ECE2;
    font-family: Georgia, serif;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 0;
    padding: 56px 48px;
    position: relative;
    overflow: hidden;
  }
  .rule {
    position: absolute;
    left: 0;
    right: 0;
    top: 0;
    height: 6px;
    background: linear-gradient(90deg, #5EEAD4 0%, #5EEAD4 58%, #E8873A 58%, #E8873A 100%);
  }
  .top {
    font-family: ui-monospace, monospace;
    font-size: 13px;
    letter-spacing: 0.08em;
    color: #9AA69E;
    text-transform: none;
    margin-bottom: 30px;
  }
  svg { width: 220px; height: 220px; display: block; margin-bottom: 18px; }
  h1 {
    font-family: 'Fraunces', Georgia, serif;
    font-optical-sizing: auto;
    font-weight: 600;
    font-size: 72px;
    letter-spacing: -0.03em;
    margin: 0;
    line-height: 1;
  }
  p {
    font-family: ui-sans-serif, system-ui, sans-serif;
    font-size: 20px;
    line-height: 1.4;
    color: #9AA69E;
    text-align: center;
    max-width: 380px;
    margin: 20px 0 0;
  }
  .bottom {
    position: absolute;
    bottom: 42px;
    left: 48px;
    right: 48px;
    display: flex;
    justify-content: space-between;
    font-family: ui-monospace, monospace;
    font-size: 12px;
    color: #9AA69E;
    border-top: 1px solid #2A3530;
    padding-top: 14px;
  }
  .bottom strong { color: #5EEAD4; font-weight: 500; }
</style>
</head>
<body>
  <div class="rule"></div>
  <div class="top">TSPLIB · WEBASSEMBLY · IN YOUR BROWSER</div>
  <svg viewBox="0 0 130 200" aria-hidden="true">
    <path d="${route}" fill="none" stroke="#5EEAD4" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" />
    ${dots.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3" fill="#E8873A" />`).join('')}
  </svg>
  <h1>teeline</h1>
  <p>Traveling Salesman Problem solver. Measured algorithms, a live tour, and the data behind it.</p>
  <div class="bottom"><span><strong>tspsolver.com</strong></span><span>MIT · open source</span></div>
</body>
</html>`

// CI and the project's local Playwright cache may not share a browser path.
// Set PLAYWRIGHT_EXECUTABLE_PATH to use a system Chrome without reinstalling.
const executablePath = process.env.PLAYWRIGHT_EXECUTABLE_PATH
// Fail early when the font package has moved; a silent Georgia fallback is
// hard to spot in a card that only ever renders once.
const browser = await chromium.launch(executablePath ? { executablePath } : {})
try {
  const page = await browser.newPage({
    viewport: { width: WIDTH, height: HEIGHT },
    deviceScaleFactor: 1,
  })
  await page.setContent(html, { waitUntil: 'load' })
  const fontReady = await page.evaluate(async () => {
    await document.fonts.ready
    return document.fonts.check('600 72px Fraunces')
  })
  if (!fontReady) throw new Error(`Fraunces did not load from ${fraunces}`)
  const png = await page.screenshot({
    type: 'png',
    clip: { x: 0, y: 0, width: WIDTH, height: HEIGHT },
  })
  writeFileSync(out, png)
  console.log(`Wrote ${out} (${WIDTH}x${HEIGHT})`)
} finally {
  await browser.close()
}
