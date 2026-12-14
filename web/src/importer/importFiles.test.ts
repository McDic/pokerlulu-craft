import { describe, expect, it } from 'vitest'
import { loadBytes, loadText } from './importFiles'
import { convertStore } from './convertStore'
import { archiveFileName, encodeArchive } from '../archive/archive'
import { gzipText } from '../archive/gzip'
import { dayPayload, ringLog } from '../test/fixtures'

const players = [
  { seat: 0, uid: 'villain', stack: 5_000, hand: ['7h', '7s'] },
  { seat: 1, uid: 'me', stack: 5_000, hand: ['Ac', 'Ad'] },
]

/** Heads-up: seat 0 is button/SB, seat 1 BB. Villain limps, hero checks, both check down. */
function hand(id: string, heroWins: boolean) {
  const winner = heroWins ? 1 : 0
  return ringLog({
    id,
    players,
    button: 0,
    sbSeat: 0,
    bbSeat: 1,
    sb: 50,
    bb: 100,
    startBet: [50, 100],
    events: [
      ['bet', 0, 50, 'call'],
      ['bet', 1, 0, 'call'],
      ['round', 'flop', [['2c', '5d', '9h']]],
      ['round', 'turn', [['2c', '5d', '9h', 'Js']]],
      ['round', 'river', [['2c', '5d', '9h', 'Js', 'Kc']]],
      ['win', [[winner, 190]]],
    ],
  })
}

function exportFile(extra: object = {}) {
  return JSON.stringify({
    format: 'pokerlulu-craft',
    kind: 'ring',
    version: 1,
    complete: true,
    days: [
      {
        day: '2026-12-01',
        data: dayPayload('2026-12-01', [
          { id: 'a', hole: 'AcAd', profit: 100 },
          { id: 'b', hole: 'AdAc', profit: -100 },
          { id: 'c', hole: 'AcAd', profit: 0 },
        ]),
      },
    ],
    logs: { a: hand('a', true), b: hand('b', false) },
    failures: [],
    ...extra,
  })
}

async function bytesOf(blob: Blob): Promise<Uint8Array<ArrayBuffer>> {
  return new Uint8Array(await blob.arrayBuffer())
}

describe('loadText + convertStore', () => {
  it("converts an export, identifies the hero, and keeps Pokerlulu's figures for every hand", () => {
    const loaded = loadText('x.json', exportFile())
    expect(loaded.files).toEqual([{ name: 'x.json', kind: 'export', hands: 2, reported: 3 }])
    expect(loaded.warnings).toEqual([])

    const result = convertStore(loaded.store)
    expect(result.hands.map(h => [h.id, h.heroSeat])).toEqual([
      ['a', 1],
      ['b', 1],
    ])
    // Pokerlulu says +100 for hand a; we rebuild +90 after 10 rake. Its figure is kept beside
    // the hand history, never inside it.
    const a = result.hands.find(h => h.id === 'a')!
    expect(a.results.find(r => r.seat === 1)!.net).toBe(90)
    expect('reported' in a).toBe(false)
    expect(result.reported.map(r => [r.id, r.profit])).toEqual([
      ['a', 100],
      ['b', -100],
      ['c', 0],
    ])
    // Hand b (a loss) has no rake and agrees with Pokerlulu; only hand a differs. Hand c simply
    // has no log yet, which is not a warning.
    expect(result.warnings.map(w => [w.code, w.handId])).toEqual([['reportedMismatch', 'a']])
  })

  it('finds the day table under one more envelope', () => {
    const wrapped = JSON.parse(exportFile())
    wrapped.days[0].data = { data: wrapped.days[0].data }
    const result = convertStore(loadText('x.json', JSON.stringify(wrapped)).store)
    expect(result.warnings.some(w => w.code === 'dayUnreadable')).toBe(false)
    expect(result.hands.every(h => h.tableNo === 7)).toBe(true)
  })

  it('says why a file is rejected', () => {
    expect(loadText('a.json', '{nope').warnings[0]).toMatchObject({ code: 'fileUnreadable', detail: 'not JSON' })
    expect(loadText('b.json', '{"format":"other"}').files[0].kind).toBe('unreadable')
    const v1 = loadText('old.json', '{"format":"pokerlulu-craft-archive","version":1,"hands":[]}')
    expect(v1.warnings[0].detail).toContain('load the export files it was made from')
  })

  it('surfaces an incomplete export and collector failures', () => {
    const loaded = loadText(
      'x.json',
      exportFile({ complete: false, failures: [{ path: '/x', status: 500, message: 'boom' }] })
    )
    const codes = loaded.warnings.map(w => w.code)
    expect(codes).toContain('exportIncomplete')
    expect(codes).toContain('collectorFailures')
  })
})

describe('archive', () => {
  it("round-trips Pokerlulu's data exactly, gzipped", async () => {
    const original = loadText('x.json', exportFile()).store
    const blob = await encodeArchive(original, new Date('2026-12-14T00:00:00Z'))
    const bytes = await bytesOf(blob)
    expect([bytes[0], bytes[1]]).toEqual([0x1f, 0x8b])

    const again = await loadBytes('archive.json.gz', bytes)
    expect(again.files[0]).toMatchObject({ kind: 'archive', hands: 2, reported: 3 })
    expect(again.warnings).toEqual([])
    // The raw payloads themselves survive, not just what the converter reads from them.
    expect(again.store).toEqual(original)
    expect(convertStore(again.store)).toEqual(convertStore(original))
    expect(archiveFileName(original)).toBe('pokerlulu-craft-archive_2026-12-01_2026-12-01.json.gz')
  })

  it('reads a gzipped export too, and reports damaged gzip data', async () => {
    const gz = new Blob(await gzipText([exportFile()]))
    expect((await loadBytes('x.json.gz', await bytesOf(gz))).files[0].kind).toBe('export')

    const damaged = await bytesOf(gz)
    damaged.fill(0, 10)
    const bad = await loadBytes('bad.json.gz', damaged)
    expect(bad.warnings[0]).toMatchObject({ code: 'fileUnreadable', detail: 'damaged gzip data' })
  })
})
