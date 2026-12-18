import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { Action, HandHistory } from '../format/handHistory'
import { heroHands } from '../analysis/heroResults'
import { testHand } from '../test/hands'
import { Postflop } from './Postflop'

const fold = (seat: number): Action => ({ seat, kind: 'fold', amount: 0, total: 0, allIn: false })
const check = (seat: number): Action => ({ seat, kind: 'check', amount: 0, total: 0, allIn: false })
const call = (seat: number, total: number): Action => ({ seat, kind: 'call', amount: total, total, allIn: false })
const raise = (seat: number, total: number): Action => ({ seat, kind: 'raise', amount: total, total, allIn: false })
const checks = [check(1), check(0)]

/**
 * The hero (seat 0, the button) opens and the big blind (seat 1) calls; `players` seats are dealt
 * in, the rest of them folding before the flop. Then it is checked down to a showdown, or the hero
 * folds the flop.
 */
function hand(id: string, players: number, o: { showdown: boolean; won: number }): HandHistory {
  const folders = Array.from({ length: players - 2 }, (_, i) => fold(i + 2))
  return testHand({
    id,
    heroSeat: 0,
    buttonSeat: 0,
    players: Array.from({ length: players }, (_, seat) => ({
      seat, name: `Player${seat}`, position: seat === 0 ? 'BTN' : seat === 1 ? 'BB' : 'CO', stack: 10_000, cards: null,
    })),
    streets: {
      preflop: [...folders, raise(0, 250), call(1, 250)],
      flop: o.showdown ? checks : [check(1), { seat: 0, kind: 'fold', amount: 0, total: 0, allIn: false }],
      turn: o.showdown ? checks : [],
      river: o.showdown ? checks : [],
    },
    board: o.showdown ? ['2c', '7d', 'Kh', '9s', '3s'] : ['2c', '7d', 'Kh'],
    results: [{ seat: 0, invested: 250, returned: 0, won: o.won, net: o.won - 250, jackpot: 0 }],
  })
}

const hands = [
  hand('a', 6, { showdown: true, won: 490 }),
  hand('b', 6, { showdown: true, won: 0 }),
  hand('c', 6, { showdown: false, won: 0 }),
  hand('d', 2, { showdown: true, won: 490 }),
]

/** The cells of the row headed `name`, as the page shows them. */
function row(name: string): string[] {
  const header = screen.getByRole('rowheader', { name })
  return within(header.closest('tr')!).getAllByRole('cell').map(c => c.textContent ?? '')
}

describe('Postflop', () => {
  it('shows every flop, then each grouping under its name, with W$SD out of its showdowns', () => {
    render(<Postflop heroes={heroHands(hands)} />)
    // 4 flops, 3 showdowns (2 won), 2 flops won. W$SD shows its 3 chances under the rate.
    expect(row('All flops')).toEqual(['4', '75.0%', '66.7%3', '50.0%'])
    // A grouping's name heads the rows under it.
    expect(screen.getByRole('rowheader', { name: 'Pot type' })).toBeTruthy()
    expect(row('Single-raised')).toEqual(['4', '75.0%', '66.7%3', '50.0%'])
    expect(row('Heads-up IP')).toEqual(['4', '75.0%', '66.7%3', '50.0%'])
    expect(row('Preflop raiser')).toEqual(['4', '75.0%', '66.7%3', '50.0%'])
    // Groups without a flop get no row.
    expect(screen.queryByRole('rowheader', { name: 'Multiway' })).toBeNull()
  })

  it('narrows everything to one table size', () => {
    render(<Postflop heroes={heroHands(hands)} />)
    fireEvent.click(screen.getByRole('button', { name: 'Heads-up' }))
    expect(row('All flops')).toEqual(['1', '100.0%', '100.0%1', '100.0%'])
  })

  it('says so when no flop was seen', () => {
    const none = testHand({ id: 'x', heroSeat: 0, players: [{ seat: 0, name: 'Player0', position: 'BTN', stack: 1, cards: null }] })
    render(<Postflop heroes={heroHands([none])} />)
    expect(screen.getByText('You saw no flop in these hands.')).toBeTruthy()
  })
})
