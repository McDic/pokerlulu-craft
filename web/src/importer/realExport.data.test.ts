/**
 * Runs the importer over real Pokerlulu downloads, if any are present locally.
 *
 * Hand histories are personal data and never committed (see .gitignore), so this suite skips
 * itself in CI and on fresh clones. Locally it is the check that matters most: every consistency
 * warning it prints is a hand the parser misread, found on data the synthetic tests could not
 * foresee. Put Pokerlulu's zips (or the .txt files inside them) in `data/`.
 *
 *   npx vitest run src/importer/realExport.data.test.ts
 */

import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { headline, heroHands } from '../analysis/heroResults'
import { buildDataset, mergeEntries } from './dataset'
import type { HandEntry } from './loadFiles'
import { loadBytes } from './loadFiles'
import { CONSISTENCY_CODES, groupWarnings } from './warnings'

const DATA = resolve(__dirname, '../../../data')
const files = existsSync(DATA)
  ? readdirSync(DATA)
      .filter(f => /\.(zip|txt)$/i.test(f))
      .map(f => join(DATA, f))
  : []

describe.skipIf(files.length === 0)('real Pokerlulu downloads', () => {
  it('parse cleanly', async () => {
    let entries: ReadonlyMap<string, HandEntry> = new Map()
    for (const file of files) {
      const loaded = await loadBytes(file, new Uint8Array(readFileSync(file)))
      const merged = mergeEntries(entries, loaded.entries)
      entries = merged.entries
      const groups = groupWarnings(loaded.warnings)
      process.stdout.write(`${file}: ${JSON.stringify({ files: loaded.files, warnings: groups })}\n`)
      expect(groups.filter(g => CONSISTENCY_CODES.includes(g.code) || g.code === 'fileUnreadable')).toEqual([])
    }
    const data = buildDataset(entries.values())
    const groups = groupWarnings(data.warnings)
    const stats = headline(heroHands(data.hands))
    process.stdout.write(
      JSON.stringify(
        {
          hands: data.hands.length,
          excluded: data.excluded,
          heroNames: data.heroes.length,
          warnings: groups,
          stakes: stats.stakes.map(s => `${s.sb}/${s.bb} x${s.hands}`),
        },
        null,
        2
      ) + '\n'
    )
    // Consistency checks: these must never fire on real data.
    expect(groups.filter(g => CONSISTENCY_CODES.includes(g.code))).toEqual([])
    expect(data.excluded.failedChecks).toBe(0)
  }, 120_000)
})
