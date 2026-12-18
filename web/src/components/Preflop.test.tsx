/**
 * The starting-hand grids: one per position, side by side.
 *
 * Plotly is stubbed (it needs a real layout engine), as in App.test.tsx.
 */

import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { HeroHand } from '../analysis/heroResults'
import type { Action, Position } from '../format/handHistory'
import { testHand } from '../test/hands'
import { Preflop } from './Preflop'

vi.mock('./plot', () => ({ default: () => <div data-testid="plot" /> }))

const fold = (seat: number): Action => ({ seat, kind: 'fold', amount: 0, total: 0, allIn: false })
const check = (seat: number): Action => ({ seat, kind: 'check', amount: 0, total: 0, allIn: false })
const call = (seat: number, total: number): Action => ({ seat, kind: 'call', amount: total, total, allIn: false })
const raise = (seat: number, total: number): Action => ({ seat, kind: 'raise', amount: total, total, allIn: false })

/** Six-handed: seat 0 LJ, 1 HJ, 2 CO, 3 BTN, 4 SB, 5 BB. The hero sits in `hero`. */
const POSITIONS: Position[] = ['LJ', 'HJ', 'CO', 'BTN', 'SB', 'BB']
/** Heads-up: seat 0 is the button and posts the small blind, seat 1 the big blind. */
const HEADS_UP: Position[] = ['BTN', 'BB']
function played(id: string, hero: number, preflop: Action[], positions = POSITIONS): HeroHand {
  const blinds = positions.length - 2
  const hand = testHand({
    id,
    buttonSeat: positions.indexOf('BTN'),
    heroSeat: hero,
    players: positions.map((position, seat) => ({
      seat, name: `Player${seat}`, position, stack: 10_000, cards: seat === hero ? ['As', 'Kd'] : null,
    })),
    posts: [{ seat: blinds, kind: 'sb', amount: 50 }, { seat: blinds + 1, kind: 'bb', amount: 100 }],
    streets: { preflop, flop: [], turn: [], river: [] },
  })
  return { hand, net: 0, rakePaid: 0, jackpotFeePaid: 0, jackpot: 0 }
}

// The hero opens from the CO and the button, and checks the big blind behind a limp.
const heroes = [
  played('a', 2, [fold(0), fold(1), raise(2, 250), fold(3), fold(4), fold(5)]),
  played('b', 3, [fold(0), fold(1), fold(2), raise(3, 250), fold(4), fold(5)]),
  played('c', 5, [fold(0), fold(1), fold(2), fold(3), call(4, 100), check(5)]),
]

const grids = () => screen.getAllByRole('figure')
const titles = () => grids().map(g => g.querySelector('strong')?.textContent)

describe('Preflop starting-hand grids', () => {
  it('draws one grid per position the hero played, in table order', () => {
    render(<Preflop heroes={heroes} />)
    expect(titles()).toEqual(['CO', 'BTN', 'BB'])
    expect(screen.getAllByTestId('plot')).toHaveLength(3)
    // Each grid sums itself up for the measure: the CO opened its one hand.
    expect(within(grids()[0]).getByText(/1 of 1 hands/)).toBeTruthy()
  })

  it('says so where a position never had the chance, instead of an empty grid', () => {
    render(<Preflop heroes={heroes} />)
    fireEvent.click(screen.getByRole('button', { name: 'RFI' }))
    // The big blind was limped to, not folded to: no chance to raise first in.
    expect(within(grids()[2]).getByText('Never folded to you here.')).toBeTruthy()
    expect(screen.getAllByTestId('plot')).toHaveLength(2)
  })

  it('lists one table per grid, named by position and measure, skipping grids with no chance', () => {
    render(<Preflop heroes={heroes} />)
    fireEvent.click(screen.getByRole('button', { name: 'RFI' }))
    const captions = [...document.querySelectorAll('.range-table caption')].map(c => c.textContent)
    expect(captions).toEqual(['CO · RFI', 'BTN · RFI'])
  })

  it('draws only the positions of the table size picked', () => {
    // Heads-up, the hero opens the button.
    const headsUp = played('d', 0, [raise(0, 250), fold(1)], HEADS_UP)
    render(<Preflop heroes={[...heroes, headsUp]} />)
    expect(titles()).toEqual(['CO', 'BTN', 'BB'])
    fireEvent.click(screen.getByRole('button', { name: 'Heads-up' }))
    expect(titles()).toEqual(['BTN'])
    expect(within(grids()[0]).getByText(/1 of 1 hands/)).toBeTruthy()
  })
})
