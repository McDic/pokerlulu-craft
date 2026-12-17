import { describe, expect, it } from 'vitest'
import type { Player } from '../format/handHistory'
import { assignPositions } from './positions'

/** Seats 1..n, as the text numbers them. */
const seats = (n: number): Player[] =>
  Array.from({ length: n }, (_, i) => ({ seat: i + 1, name: `Player${i + 1}`, position: null, stack: 0, cards: null }))

describe('assignPositions', () => {
  it('names a full nine-handed table', () => {
    const p = seats(9)
    assignPositions(p, 9, 1, 2)
    expect(p.map(x => x.position)).toEqual(['SB', 'BB', 'UTG', 'UTG+1', 'UTG+2', 'LJ', 'HJ', 'CO', 'BTN'])
  })

  it('names six-handed from the button back', () => {
    const p = seats(6)
    assignPositions(p, 3, 4, 5)
    expect(p.map(x => x.position)).toEqual(['HJ', 'CO', 'BTN', 'SB', 'BB', 'LJ'])
  })

  it('calls the heads-up button BTN', () => {
    const p = seats(2)
    assignPositions(p, 1, 1, 2)
    expect(p.map(x => x.position)).toEqual(['BTN', 'BB'])
  })

  it('names nobody BTN when the button is on an empty seat', () => {
    const p = seats(6).filter(x => x.seat !== 3)
    assignPositions(p, 3, 4, 5)
    expect(p.map(x => x.position)).toEqual(['HJ', 'CO', 'SB', 'BB', 'LJ'])
  })
})
