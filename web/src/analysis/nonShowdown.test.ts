import { describe, expect, it } from 'vitest'
import type { Action, ActionKind, HandHistory, Player, Street } from '../format/handHistory'
import { testHand } from '../test/hands'
import { nonShowdownEnd } from './nonShowdown'

const player = (seat: number): Player => ({ seat, name: `Player${seat}`, position: null, stack: 10_000, cards: null })
const act = (seat: number, kind: ActionKind, amount = 0): Action => ({ seat, kind, amount, total: amount, allIn: false })

/** A three-handed hand, the hero in seat 1, with the given actions. */
function hand(streets: Partial<Record<Street, Action[]>>): HandHistory {
  return testHand({
    heroSeat: 1,
    players: [player(1), player(2), player(3)],
    streets: { preflop: [], flop: [], turn: [], river: [], ...streets },
  })
}

describe('where a hand ended without a showdown', () => {
  it('counts hands never played before the flop as blinds: walks, blinds given up, plain folds', () => {
    // A walk: everyone folds to the hero in the big blind, who never acts.
    expect(nonShowdownEnd(hand({ preflop: [act(2, 'fold'), act(3, 'fold')] }))).toEqual({ part: 'blinds', folded: false })
    // The big blind given up to a raise.
    expect(nonShowdownEnd(hand({ preflop: [act(2, 'raise', 300), act(3, 'fold'), act(1, 'fold')] }))).toEqual({
      part: 'blinds',
      folded: true,
    })
    // A fold with nothing in.
    expect(nonShowdownEnd(hand({ preflop: [act(1, 'fold'), act(2, 'fold')] }))).toEqual({ part: 'blinds', folded: true })
  })

  it('counts an entry post like a blind: given up when folded, not voluntary when checked', () => {
    const posted = (streets: Partial<Record<Street, Action[]>>) => {
      const h = hand(streets)
      h.posts = [{ seat: 2, kind: 'sb', amount: 50 }, { seat: 3, kind: 'bb', amount: 100 }, { seat: 1, kind: 'post', amount: 100 }]
      return h
    }
    // The post given up to a raise.
    expect(nonShowdownEnd(posted({ preflop: [act(1, 'fold'), act(2, 'raise', 300), act(3, 'fold')] }))).toEqual({ part: 'blinds', folded: true })
    expect(nonShowdownEnd(posted({ preflop: [act(2, 'raise', 300), act(3, 'fold'), act(1, 'fold')] }))).toEqual({ part: 'blinds', folded: true })
    // Checked, then folded on the flop: the hand ended on the flop.
    const checked = { preflop: [act(1, 'check'), act(2, 'call', 50), act(3, 'check')], flop: [act(2, 'bet', 200), act(3, 'fold'), act(1, 'fold')] }
    expect(nonShowdownEnd(posted(checked))).toEqual({ part: 'flop', folded: true })
  })

  it('counts a walk as blinds even when nobody posted the small blind', () => {
    const walk = hand({ preflop: [act(2, 'fold'), act(3, 'fold')] })
    walk.posts = [{ seat: 1, kind: 'bb', amount: 100 }]
    expect(nonShowdownEnd(walk)).toEqual({ part: 'blinds', folded: false })
  })

  it('counts an all-in before the flop that everyone folded to as preflop', () => {
    const shove: Action = { seat: 1, kind: 'raise', amount: 10_000, total: 10_000, allIn: true }
    expect(nonShowdownEnd(hand({ preflop: [shove, act(2, 'fold'), act(3, 'fold')] }))).toEqual({ part: 'preflop', folded: false })
  })

  it('counts hands the hero called or raised in before the flop as preflop', () => {
    // An open folded to a 3-bet.
    const threeBet = [act(1, 'raise', 300), act(2, 'raise', 900), act(3, 'fold'), act(1, 'fold')]
    expect(nonShowdownEnd(hand({ preflop: threeBet }))).toEqual({ part: 'preflop', folded: true })
    // A steal.
    expect(nonShowdownEnd(hand({ preflop: [act(1, 'raise', 300), act(2, 'fold'), act(3, 'fold')] }))).toEqual({
      part: 'preflop',
      folded: false,
    })
    // A small blind that completes, then folds to the big blind's raise.
    const complete = [act(3, 'fold'), act(1, 'call', 50), act(2, 'raise', 400), act(1, 'fold')]
    expect(nonShowdownEnd(hand({ preflop: complete }))).toEqual({ part: 'preflop', folded: true })
  })

  it("names the street of the hero's fold, even when the others play on", () => {
    // A big blind that checks a limped pot is not voluntary, but the hand ends on the flop.
    const limped = { preflop: [act(2, 'call', 100), act(3, 'fold'), act(1, 'check')] }
    expect(nonShowdownEnd(hand({ ...limped, flop: [act(1, 'check'), act(2, 'bet', 200), act(1, 'fold')] }))).toEqual({
      part: 'flop',
      folded: true,
    })
    // The hero folds the flop; one opponent folds to the other on the turn.
    const multiway = hand({
      preflop: [act(2, 'raise', 300), act(3, 'call', 300), act(1, 'call', 200)],
      flop: [act(1, 'check'), act(2, 'bet', 500), act(3, 'call', 500), act(1, 'fold')],
      turn: [act(2, 'bet', 1000), act(3, 'fold')],
    })
    expect(nonShowdownEnd(multiway)).toEqual({ part: 'flop', folded: true })
  })

  it('names the street on which the last opponent folded when the hero took the pot', () => {
    const preflop = [act(1, 'raise', 300), act(2, 'call', 300), act(3, 'fold')]
    const checked = [act(2, 'check'), act(1, 'check')]
    const river = hand({ preflop, flop: checked, turn: checked, river: [act(2, 'check'), act(1, 'bet', 500), act(2, 'fold')] })
    expect(nonShowdownEnd(river)).toEqual({ part: 'river', folded: false })
    const turn = hand({ preflop, flop: checked, turn: [act(2, 'bet', 300), act(1, 'raise', 900), act(2, 'fold')] })
    expect(nonShowdownEnd(turn)).toEqual({ part: 'turn', folded: false })
  })

  it('leaves showdowns out', () => {
    const checked = [act(2, 'check'), act(1, 'check')]
    const showdown = hand({
      preflop: [act(1, 'raise', 300), act(2, 'call', 300), act(3, 'fold')],
      flop: checked,
      turn: checked,
      river: checked,
    })
    expect(nonShowdownEnd(showdown)).toBeNull()
  })
})
