import { describe, expect, it } from 'vitest'
import { buildDataset, mergeEntries, unidentifiedHands } from './dataset'
import { loadText } from './loadFiles'
import { ENTRY_POST, JACKPOT, RUN_TWICE_SIDE_POT, SHOWDOWN, TWO_MAX, sessionFile } from '../test/sampleHands'

const read = (name: string, ...hands: string[]) => loadText(name, sessionFile(...hands)).entries

describe('mergeEntries', () => {
  it('counts a hand in two overlapping downloads once', () => {
    const first = mergeEntries(new Map(), read('a.txt', SHOWDOWN, ENTRY_POST))
    expect(first).toMatchObject({ added: 2, duplicates: 0 })
    const second = mergeEntries(first.entries, read('a.txt', ENTRY_POST, JACKPOT))
    expect(second).toMatchObject({ added: 1, duplicates: 1 })
    expect([...second.entries.keys()]).toHaveLength(3)
  })

  it('leaves out a repeated hand whose text differs, since either copy could be the wrong one', () => {
    const first = mergeEntries(new Map(), read('a.txt', SHOWDOWN, ENTRY_POST))
    const changed = SHOWDOWN.replace('Player3: folds', 'Player3: folds ')
    const second = mergeEntries(first.entries, read('b.txt', changed))
    const kept = second.entries.get('1000000000000000001')!
    expect(kept.source).toBe('a.txt')
    expect(kept.warnings).toEqual([
      { code: 'duplicateMismatch', file: 'b.txt', handId: '1000000000000000001', detail: 'differs from the copy in a.txt' },
    ])
    // The same file again adds no second warning.
    const third = mergeEntries(second.entries, read('b.txt', changed))
    expect(third.entries.get('1000000000000000001')!.warnings).toHaveLength(1)

    const data = buildDataset(third.entries.values())
    expect(data.hands.map(h => h.id)).toEqual(['1000000000000000002'])
    expect(data.excluded.failedChecks).toBe(1)
    expect(data.warnings.map(w => w.code)).toEqual(['duplicateMismatch'])
  })

  it('counts new and repeated hands by what counts once the whole load is in', () => {
    const changed = SHOWDOWN.replace('Player3: folds', 'Player3: folds ')
    // One load: the differing copy comes after the first one was taken in as new.
    const both = mergeEntries(new Map(), [...read('a.txt', SHOWDOWN, ENTRY_POST), ...read('b.txt', changed)])
    expect(both).toMatchObject({ added: 1, duplicates: 0 })
    // Two loads: the second leaves out a hand the first counted, and adds nothing.
    const first = mergeEntries(new Map(), read('a.txt', SHOWDOWN, ENTRY_POST))
    expect(mergeEntries(first.entries, read('b.txt', changed))).toMatchObject({ added: 0, duplicates: 0 })
  })

  it('does not count a hand that fails its checks as a new hand', () => {
    const broken = SHOWDOWN.replace('Total pot 3,450', 'Total pot 3,500')
    expect(mergeEntries(new Map(), read('a.txt', broken, ENTRY_POST))).toMatchObject({ added: 1, duplicates: 0 })
  })
})

describe('buildDataset', () => {
  it('keeps the hands that count, in the order played, and counts the ones left out', () => {
    const { entries } = mergeEntries(new Map(), read('x.txt', JACKPOT, TWO_MAX, ENTRY_POST, SHOWDOWN))
    const data = buildDataset(entries.values())
    expect(data.hands.map(h => h.id)).toEqual(['1000000000000000001', '1000000000000000002', '1000000000000000004'])
    expect(data.excluded).toEqual({ twoMaxTable: 1, otherGame: 0, failedChecks: 0 })
    expect(data.heroes).toEqual([{ name: '룰루짱', hands: 3 }])
    expect(data.warnings).toEqual([])
  })

  it('warns when more than one name holds the hero cards, and keeps every hand', () => {
    const renamed = ENTRY_POST.replaceAll('룰루짱', '새닉네임')
    const { entries } = mergeEntries(new Map(), read('x.txt', SHOWDOWN, renamed, JACKPOT))
    const data = buildDataset(entries.values())
    expect(data.hands).toHaveLength(3)
    expect(data.heroes).toEqual([
      { name: '룰루짱', hands: 2 },
      { name: '새닉네임', hands: 1 },
    ])
    expect(data.warnings).toEqual([{ code: 'multipleHeroes', detail: '룰루짱 (2), 새닉네임 (1)' }])
  })

  it('leaves out, for safety, a hand that could not be read or failed a check, and keeps the rest', () => {
    const broken = SHOWDOWN.replace('Total pot 3,450', 'Total pot 3,500')
    const unknown = JACKPOT.replace('Player2: folds', 'Player2: folds\nPlayer2: says hi')
    const noHero = ENTRY_POST.replace('Dealt to 룰루짱 [Kh Qh]\n', '')
    const { entries } = mergeEntries(new Map(), read('x.txt', broken, unknown, noHero, RUN_TWICE_SIDE_POT))
    const data = buildDataset(entries.values())
    // The run-twice hand has a warning too, but a gap filled exactly: it counts.
    expect(data.hands.map(h => h.id)).toEqual(['1000000000000000005'])
    expect(data.excluded).toEqual({ twoMaxTable: 0, otherGame: 0, failedChecks: 3 })
    expect(new Set(data.warnings.map(w => w.code))).toEqual(
      new Set(['potMismatch', 'payoutMismatch', 'unknownLine', 'heroNotFound', 'unloggedPayout'])
    )
  })
})

describe('unidentifiedHands', () => {
  it('counts hands whose first line could not be read, which have no entry', () => {
    const headless = SHOWDOWN.replace(' KST', '')
    const loaded = loadText('a.txt', sessionFile(headless, ENTRY_POST))
    expect(loaded.entries).toHaveLength(1)
    expect(unidentifiedHands(loaded.warnings)).toBe(1)
    // A hand-level warning that names its hand is counted with the hand, not here.
    expect(unidentifiedHands([{ code: 'handUnreadable', file: 'a.txt', handId: '1', detail: 'no summary' }])).toBe(0)
  })
})
