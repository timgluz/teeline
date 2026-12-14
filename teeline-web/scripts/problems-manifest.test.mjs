import {
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import {
  DOCS_DIR,
  MANIFEST_PATH,
  buildProblemsManifest,
  checkProblemsManifest,
  expectedDataUrl,
  renderProblemsManifest,
} from './generate-problems-manifest.mjs'

describe('problem manifest', () => {
  it('matches the committed manifest generated from docs/problems', () => {
    const result = checkProblemsManifest()
    expect(result.reason).toBeNull()
    expect(result.ok).toBe(true)
  })

  it('contains every problem doc with safe ids and city counts', () => {
    const docs = readdirSync(DOCS_DIR).filter((name) => name.endsWith('.md'))
    const manifest = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8'))
    expect(manifest).toEqual(buildProblemsManifest())
    expect(manifest).toHaveLength(docs.length)
    for (const entry of manifest) {
      expect(entry.id).toMatch(/^[A-Za-z0-9_-]+$/)
      expect(Number.isInteger(entry.cities)).toBe(true)
      expect(entry.cities).toBeGreaterThan(0)
    }
  })

  it('uses the tsplib/{id}.tsp dataset URL convention for every doc', () => {
    for (const name of readdirSync(DOCS_DIR).filter((n) => n.endsWith('.md'))) {
      const text = readFileSync(join(DOCS_DIR, name), 'utf8')
      const id = text.match(/^id:\s*"([^"]+)"/m)?.[1]
      const dataUrl = text.match(/^dataUrl:\s*"([^"]+)"/m)?.[1]
      expect(id, name).toBeTruthy()
      expect(dataUrl, name).toBe(expectedDataUrl(id))
    }
  })

  it('renders a stable sorted manifest and detects staleness', () => {
    const manifest = buildProblemsManifest()
    expect(renderProblemsManifest(manifest)).toBe(
      renderProblemsManifest(
        [...manifest].sort((a, b) => a.id.localeCompare(b.id)),
      ),
    )
    const expected = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8'))
    expect(expected.length).toBeGreaterThan(20)
  })

  it('reports stale and missing manifest files in check mode', () => {
    const dir = mkdtempSync(join(tmpdir(), 'teeline-manifest-'))
    const stalePath = join(dir, 'problems.json')
    writeFileSync(stalePath, '[]\n')
    expect(checkProblemsManifest({ manifestPath: stalePath })).toEqual({
      ok: false,
      reason:
        'manifest is stale; run node scripts/generate-problems-manifest.mjs',
    })
    expect(
      checkProblemsManifest({ manifestPath: join(dir, 'missing.json') }),
    ).toEqual({ ok: false, reason: 'manifest file is missing' })
    rmSync(dir, { recursive: true, force: true })
  })
})
