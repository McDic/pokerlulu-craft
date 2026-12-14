/**
 * Runs the importer over real exports, if any are present locally.
 *
 * Exports are personal data and never committed (see .gitignore), so this suite skips itself in
 * CI and on fresh clones. Locally it is the check that matters most: every consistency warning it
 * prints is a hand the converter misread, found on data the synthetic fixtures could not foresee.
 *
 *   npx vitest run src/importer/realExport.data.test.ts
 */

import { readdirSync, readFileSync, existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { loadBytes, loadText } from './importFiles'
import { convertStore } from './convertStore'
import { groupWarnings } from './warnings'
import { buildTimeline, headline, heroHands } from '../analysis/heroResults'
import { encodeArchive } from '../archive/archive'

const ROOT = resolve(__dirname, '../../..')
const files = [ROOT, join(ROOT, 'data')]
  .filter(existsSync)
  .flatMap(dir => readdirSync(dir).filter(f => /^pokerlulu-ring_.*\.json$/.test(f)).map(f => join(dir, f)))

describe.skipIf(files.length === 0)('real exports', () => {
  it.each(files)('%s converts cleanly', file => {
    const loaded = loadText(file, readFileSync(file, 'utf8'))
    const result = convertStore(loaded.store)
    const groups = groupWarnings(result.warnings)
    const stats = headline(buildTimeline(heroHands(result.hands), result.reported))
    process.stdout.write(
      JSON.stringify(
        {
          file,
          hands: result.hands.length,
          warnings: groups,
          headline: { ...stats, stakes: stats.stakes.map(s => `${s.sb}/${s.bb} x${s.hands}`) },
        },
        null,
        2
      ) + '\n'
    )
    // Consistency checks: these must never fire on real data.
    const broken = groups.filter(g =>
      [
        'stackMismatch',
        'negativeRake',
        'logUnreadable',
        'heroNotFound',
        'unknownCommand',
        'unknownAction',
        'reportedMismatch',
      ].includes(g.code)
    )
    expect(broken).toEqual([])
  })

  it.each(files)('%s survives an archive round trip unchanged', async file => {
    const original = loadText(file, readFileSync(file, 'utf8')).store
    const blob = await encodeArchive(original)
    const again = await loadBytes('archive.json.gz', new Uint8Array(await blob.arrayBuffer()))
    process.stdout.write(`${file}: archive ${blob.size} bytes gzipped\n`)
    expect(again.store).toEqual(original)
  })
})
