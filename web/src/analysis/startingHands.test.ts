import { describe, expect, it } from 'vitest'
import { cellCombos, cellLabel, gridCell, HAND_CLASSES, handClass } from './startingHands'

const RANKS = '23456789TJQKA'
const SUITS = 'shdc'
const DECK = [...RANKS].flatMap(r => [...SUITS].map(s => r + s))
const ALL_COMBOS = DECK.flatMap((a, i) => DECK.slice(i + 1).map(b => [a, b]))

describe('gridCell', () => {
  it('puts pairs on the diagonal, suited above it and offsuit below', () => {
    expect(gridCell(['As', 'Ad'])).toEqual({ row: 0, col: 0 })
    expect(gridCell(['Ks', 'As'])).toEqual({ row: 0, col: 1 })
    expect(gridCell(['Kd', 'As'])).toEqual({ row: 1, col: 0 })
    expect(gridCell(['2c', '7h'])).toEqual({ row: 12, col: 7 })
  })

  it('names cells the usual way', () => {
    expect(cellLabel(0, 0)).toBe('AA')
    expect(cellLabel(0, 1)).toBe('AKs')
    expect(cellLabel(1, 0)).toBe('AKo')
    expect(cellLabel(12, 7)).toBe('72o')
    expect(cellLabel(12, 12)).toBe('22')
  })

  it('places all 1,326 combinations, as many in each cell as the cell holds', () => {
    const counts = Array.from({ length: 13 }, () => Array<number>(13).fill(0))
    for (const combo of ALL_COMBOS) {
      const cell = gridCell(combo)!
      counts[cell.row][cell.col]++
      expect(cellLabel(cell.row, cell.col)).toContain(combo[0][0])
    }
    for (let row = 0; row < 13; row++) for (let col = 0; col < 13; col++) expect(counts[row][col]).toBe(cellCombos(row, col))
  })

  it('rejects what is not two distinct cards', () => {
    expect(gridCell(null)).toBeNull()
    expect(gridCell(['As'])).toBeNull()
    expect(gridCell(['As', 'As'])).toBeNull()
    expect(gridCell(['Xs', 'Ad'])).toBeNull()
  })
})

describe('handClass', () => {
  it.each([
    [['As', 'Ad'], 'pairHigh'],
    [['Ts', 'Td'], 'pairHigh'],
    [['9s', '9d'], 'pairMid'],
    [['6s', '6d'], 'pairMid'],
    [['5s', '5d'], 'pairLow'],
    [['As', 'Ks'], 'suitedBroadway'],
    [['Js', 'Ts'], 'suitedBroadway'],
    [['As', '5s'], 'suitedAce'],
    [['Ts', '9s'], 'suitedConnector'],
    [['5s', '4s'], 'suitedConnector'],
    [['Ks', '9s'], 'suitedBroadwayX'],
    [['Qs', '7s'], 'suitedBroadwayX'],
    [['9s', '6s'], 'suitedGapper'],
    [['9s', '5s'], 'suitedTrash'],
    [['7s', '2s'], 'suitedTrash'],
    [['Ad', 'Ks'], 'offsuitBroadway'],
    [['Ad', '7s'], 'offsuitAce'],
    [['9d', '8s'], 'offsuitConnector'],
    [['Kd', '4s'], 'offsuitBroadwayX'],
    [['8d', '5s'], 'offsuitGapper'],
    [['7d', '2s'], 'offsuitTrash'],
  ])('%j is %s', (cards, expected) => {
    expect(handClass(cards)).toBe(expected)
  })

  it('puts every combination in exactly one class, and every class is reached', () => {
    const seen = new Set(ALL_COMBOS.map(c => handClass(c)))
    expect(seen.has(null)).toBe(false)
    expect([...seen].sort()).toEqual([...HAND_CLASSES].sort())
  })
})
