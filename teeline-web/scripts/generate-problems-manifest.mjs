// Generate the server-side allowlist of published problem instances.
//
// Pages Functions cannot read the Astro content collection, so the upload
// handler imports this committed manifest. `--check` fails when docs/problems
// changed without regenerating it; the manifest test does the same in CI.

import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
export const DOCS_DIR = join(root, '..', 'docs', 'problems')
export const MANIFEST_PATH = join(root, 'functions', 'lib', 'problems.json')

const SAFE_ID = /^[A-Za-z0-9_-]+$/
export const TSPLIB_BASE_URL = 'https://static.tspsolver.com/tsplib'

export function expectedDataUrl(id) {
  return `${TSPLIB_BASE_URL}/${id}.tsp`
}

function frontmatter(text, filename) {
  if (!text.startsWith('---\n')) {
    throw new Error(`${filename}: missing frontmatter`)
  }
  const end = text.indexOf('\n---', 4)
  if (end === -1) throw new Error(`${filename}: unterminated frontmatter`)
  return text.slice(4, end)
}

export function parseProblemDoc(text, filename) {
  const fm = frontmatter(text, filename)
  const field = (name) => {
    const match = fm.match(new RegExp(`^${name}:\\s*(.+)$`, 'm'))
    return match ? match[1].trim().replace(/^"|"$/g, '') : null
  }
  const id = field('id')
  const citiesRaw = field('cities')
  const dataUrl = field('dataUrl')
  if (!id || !SAFE_ID.test(id)) {
    throw new Error(`${filename}: invalid or missing id`)
  }
  if (id !== basename(filename, '.md')) {
    throw new Error(`${filename}: id "${id}" does not match filename`)
  }
  const cities = Number(citiesRaw)
  if (!Number.isInteger(cities) || cities <= 0) {
    throw new Error(`${filename}: invalid cities "${citiesRaw}"`)
  }
  if (dataUrl !== expectedDataUrl(id)) {
    throw new Error(
      `${filename}: unexpected dataUrl "${dataUrl}" (expected ${expectedDataUrl(id)})`,
    )
  }
  return { id, cities }
}

export function buildProblemsManifest(docsDir = DOCS_DIR) {
  return readdirSync(docsDir)
    .filter((name) => name.endsWith('.md'))
    .map((name) =>
      parseProblemDoc(readFileSync(join(docsDir, name), 'utf8'), name),
    )
    .sort((a, b) => a.id.localeCompare(b.id))
}

export function renderProblemsManifest(entries) {
  return `${JSON.stringify(entries, null, 2)}\n`
}

export function writeProblemsManifest({
  docsDir = DOCS_DIR,
  manifestPath = MANIFEST_PATH,
} = {}) {
  writeFileSync(
    manifestPath,
    renderProblemsManifest(buildProblemsManifest(docsDir)),
  )
  return manifestPath
}

export function checkProblemsManifest({
  docsDir = DOCS_DIR,
  manifestPath = MANIFEST_PATH,
} = {}) {
  const expected = renderProblemsManifest(buildProblemsManifest(docsDir))
  let actual = ''
  try {
    actual = readFileSync(manifestPath, 'utf8')
  } catch {
    return { ok: false, reason: 'manifest file is missing' }
  }
  if (actual !== expected) {
    return {
      ok: false,
      reason:
        'manifest is stale; run node scripts/generate-problems-manifest.mjs',
    }
  }
  return { ok: true, reason: null }
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const check = process.argv.includes('--check')
  if (check) {
    const result = checkProblemsManifest()
    if (!result.ok) {
      console.error(`[problems-manifest] ERROR: ${result.reason}`)
      process.exit(1)
    }
    console.log('[problems-manifest] up to date')
  } else {
    const path = writeProblemsManifest()
    console.log(`[problems-manifest] wrote ${path}`)
  }
}
