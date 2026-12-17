import { describe, expect, it } from 'vitest'
import { buildDataset, mergeEntries } from './dataset'
import { loadText } from './loadFiles'
import { ENTRY_POST, JACKPOT, SHOWDOWN, TWO_MAX, sessionFile } from '../test/sampleHands'

const read = (name: string, ...hands: string[]) => loadText(name, sessionFile(...hands)).entries

describe('mergeEntries', () => {
  it('counts a hand in two overlapping downloads once', () => {
    const first = mergeEntries(new Map(), read('a.txt', SHOWDOWN, ENTRY_POST))
    expect(first).toMatchObject({ added: 2, duplicates: 0, warnings: [] })
    const second = mergeEntries(first.entries, read('a.txt', ENTRY_POST, JACKPOT))
    expect(second).toMatchObject({ added: 1, duplicates: 1, warnings: [] })
    expect([...second.entries.keys()]).toHaveLength(3)
  })

  it('flags a repeated hand whose text differs', () => {
    const first = mergeEntries(new Map(), read('a.txt', SHOWDOWN))
    const changed = SHOWDOWN.replace('Player3: folds', 'Player3: folds ')
    const second = mergeEntries(first.entries, read('b.txt', changed))
    expect(second.warnings).toMatchObject([
      { code: 'duplicateMismatch', file: 'b.txt', handId: '1000000000000000001', detail: 'differs from the copy in a.txt' },
    ])
    expect(second.entries.get('1000000000000000001')!.source).toBe('a.txt')
  })
})

describe('buildDataset', () => {
  it('keeps the hands that count, in the order played, and counts the ones left out', () => {
    const { entries } = mergeEntries(new Map(), read('x.txt', JACKPOT, TWO_MAX, ENTRY_POST, SHOWDOWN))
    const data = buildDataset(entries.values())
    expect(data.hands.map(h => h.id)).toEqual(['1000000000000000001', '1000000000000000002', '1000000000000000004'])
    expect(data.excluded).toEqual({ twoMaxTable: 1, otherGame: 0 })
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
})
