/**
 * The all-in equity section's notes. jsdom has no Web Workers, so the calculation cannot run
 * here: what is checked is what the section says about it.
 *
 * Plotly is stubbed (it needs a real layout engine), as in App.test.tsx.
 */

import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { HeroHand } from '../analysis/heroResults'
import type { Action, Card } from '../format/handHistory'
import { testHand } from '../test/hands'
import { AllInEquity } from './AllInEquity'

vi.mock('./plot', () => ({ default: () => <div data-testid="plot" /> }))

const act = (seat: number, kind: Action['kind'], total: number): Action => ({ seat, kind, amount: total, total, allIn: true })

/** A heads-up preflop all-in run out to the river; the opponent's cards shown or not. */
function allIn(id: string, opponent: Card[] | null): HeroHand {
  const hand = testHand({
    id,
    heroSeat: 1,
    players: [
      { seat: 0, name: 'Player0', position: 'BTN', stack: 1_000, cards: opponent },
      { seat: 1, name: '룰루짱', position: 'BB', stack: 1_000, cards: ['As', 'Ad'] },
    ],
    streets: { preflop: [act(0, 'raise', 1_000), act(1, 'call', 1_000)], flop: [], turn: [], river: [] },
    board: ['2c', '7h', '9d', 'Jc', '3s'],
    results: [
      { seat: 0, invested: 1_000, returned: 0, won: 0, net: -1_000, jackpot: 0 },
      { seat: 1, invested: 1_000, returned: 0, won: 2_000, net: 1_000, jackpot: 0 },
    ],
  })
  return { hand, net: 1_000, rakePaid: 0, jackpotFeePaid: 0, jackpot: 0 }
}

describe('AllInEquity', () => {
  it('says so when there is no all-in to show', () => {
    render(<AllInEquity heroes={[]} />)
    expect(screen.getByText('No all-in hands that were run out with every hand shown.')).toBeTruthy()
    expect(screen.queryByTestId('plot')).toBeNull()
  })

  it('says why nothing is drawn where the browser cannot work equity out, and what it left out', () => {
    render(<AllInEquity heroes={[allIn('a', ['Kc', 'Kd']), allIn('b', null)]} />)
    expect(screen.getByText(/cannot run the equity calculation/)).toBeTruthy()
    expect(screen.getByText(/^1 more all-in hands are not in the chart/)).toBeTruthy()
    expect(screen.queryByTestId('plot')).toBeNull()
  })
})
