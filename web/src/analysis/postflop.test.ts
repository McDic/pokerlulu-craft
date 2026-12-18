import { describe, expect, it } from 'vitest'
import type { Action, HandHistory, Position, SeatResult } from '../format/handHistory'
import { breakdown, measured } from './breakdowns'
import { heroHands } from './heroResults'
import { countBy, countRecords, flopSpot, postflopRecord, postflopRecords } from './postflop'
import { testHand } from '../test/hands'

const fold = (seat: number): Action => ({ seat, kind: 'fold', amount: 0, total: 0, allIn: false })
const check = (seat: number): Action => ({ seat, kind: 'check', amount: 0, total: 0, allIn: false })
const call = (seat: number, total: number, allIn = false): Action => ({ seat, kind: 'call', amount: total, total, allIn })
const raise = (seat: number, total: number, allIn = false): Action => ({ seat, kind: 'raise', amount: total, total, allIn })
const bet = (seat: number, total: number): Action => ({ seat, kind: 'bet', amount: total, total, allIn: false })

const FLOP = ['2c', '7d', 'Kh']
const BOARD = [...FLOP, '9s', '3s']

/** Six-handed: seat 0 LJ, 1 HJ, 2 CO, 3 BTN, 4 SB, 5 BB. The hero sits in `hero`. */
const POSITIONS: Position[] = ['LJ', 'HJ', 'CO', 'BTN', 'SB', 'BB']
function hand(
  hero: number,
  streets: Partial<HandHistory['streets']>,
  o: { board?: string[]; won?: number; net?: number; players?: number } = {}
): HandHistory {
  const won = o.won ?? 0
  const results: SeatResult[] = [
    { seat: hero, invested: won - (o.net ?? won), returned: 0, won, net: o.net ?? won, jackpot: 0 },
  ]
  return testHand({
    id: `h${Math.random()}`,
    buttonSeat: 3,
    heroSeat: hero,
    players: POSITIONS.slice(0, o.players ?? 6).map((position, seat) => ({
      seat, name: `Player${seat}`, position, stack: 10_000, cards: null,
    })),
    posts: [{ seat: 4, kind: 'sb', amount: 50 }, { seat: 5, kind: 'bb', amount: 100 }],
    streets: { preflop: [], flop: [], turn: [], river: [], ...streets },
    board: o.board ?? FLOP,
    results,
  })
}

/** Everyone but `stay` folds in turn, from the first seat to act. */
const foldsExcept = (...stay: number[]) => [0, 1, 2, 3, 4, 5].filter(s => !stay.includes(s)).map(fold)

/** CO (2) opens, everyone folds to the big blind (5), who calls. */
const coVsBb = [fold(0), fold(1), raise(2, 250), fold(3), fold(4), call(5, 250)]

describe('flopSpot', () => {
  it('puts the preflop raiser in position when the big blind checks to them', () => {
    expect(flopSpot(hand(2, { preflop: coVsBb, flop: [check(5), bet(2, 300), fold(5)] }))).toEqual({
      potType: 'srp', flopPosition: 'ip', role: 'raiser',
    })
  })

  it('puts the caller in the big blind out of position: they act first on the flop', () => {
    expect(flopSpot(hand(5, { preflop: coVsBb, flop: [check(5), check(2)] }))).toEqual({
      potType: 'srp', flopPosition: 'oop', role: 'caller',
    })
  })

  it('counts the bets and raises before the flop for the pot type', () => {
    const threeBet = [fold(0), fold(1), raise(2, 250), raise(3, 800), fold(4), fold(5), call(2, 800)]
    expect(flopSpot(hand(2, { preflop: threeBet, flop: [check(2), check(3)] }))).toMatchObject({ potType: '3bp', role: 'caller' })
    const fourBet = [fold(0), fold(1), raise(2, 250), raise(3, 800), fold(4), fold(5), raise(2, 2_000), call(3, 2_000)]
    expect(flopSpot(hand(3, { preflop: fourBet, flop: [check(2), check(3)] }))).toMatchObject({ potType: '4bp', role: 'caller' })
    const fiveBet = [...fourBet.slice(0, -1), raise(3, 5_000), call(2, 5_000)]
    expect(flopSpot(hand(3, { preflop: fiveBet, flop: [check(2), check(3)] }))).toMatchObject({ potType: '4bp', role: 'raiser' })
  })

  it('calls a pot nobody raised limped, for the pot type and the role', () => {
    const limped = [call(0, 100), fold(1), fold(2), fold(3), fold(4), check(5)]
    expect(flopSpot(hand(0, { preflop: limped, flop: [check(5), check(0)] }))).toEqual({
      potType: 'limped', flopPosition: 'ip', role: 'limped',
    })
  })

  it('calls three players or more multiway', () => {
    const preflop = [fold(0), fold(1), raise(2, 250), call(3, 250), fold(4), call(5, 250)]
    expect(flopSpot(hand(3, { preflop, flop: [check(5), check(2), check(3)] }))?.flopPosition).toBe('multiway')
  })

  it('gives an all-in before the flop a group of its own: nobody acts on that flop', () => {
    const preflop = [...foldsExcept(2, 5).slice(0, 2), raise(2, 10_000, true), fold(3), fold(4), call(5, 10_000, true)]
    expect(flopSpot(hand(2, { preflop }, { board: BOARD }))).toEqual({ potType: 'srp', flopPosition: 'allIn', role: 'raiser' })
  })

  it('calls the hero all in preflop too when only the hero still has chips: nobody to bet against', () => {
    // The CO's shove is called by a hero who covers it: the hero has chips, but nobody to bet into.
    const preflop = [fold(0), fold(1), raise(2, 9_000, true), fold(3), fold(4), call(5, 9_000)]
    expect(flopSpot(hand(5, { preflop }, { board: BOARD }))).toEqual({ potType: 'srp', flopPosition: 'allIn', role: 'caller' })
  })

  it('calls a flop multiway when a third player went all in before it, though only two can bet', () => {
    const preflop = [fold(0), fold(1), raise(2, 250), raise(3, 1_000, true), fold(4), call(5, 1_000), call(2, 1_000)]
    expect(flopSpot(hand(2, { preflop, flop: [check(5), check(2)] }))?.flopPosition).toBe('multiway')
  })

  it('goes by who acts first on the flop, not by the names of the positions', () => {
    // Heads-up behind a dead button the small blind is named BTN, yet acts first after the flop.
    const deadButton = testHand({
      id: 'dead-button',
      buttonSeat: 3,
      heroSeat: 4,
      players: [
        { seat: 4, name: 'Player4', position: 'BTN', stack: 10_000, cards: null },
        { seat: 5, name: 'Player5', position: 'BB', stack: 10_000, cards: null },
      ],
      posts: [{ seat: 4, kind: 'sb', amount: 50 }, { seat: 5, kind: 'bb', amount: 100 }],
      streets: { preflop: [raise(4, 250), call(5, 250)], flop: [check(4), check(5)], turn: [], river: [] },
      board: FLOP,
    })
    expect(flopSpot(deadButton)?.flopPosition).toBe('oop')
  })

  it('does not count an entry post as a raise', () => {
    // Seat 0 posted a big blind to be dealt in at once, then checked its option: still a limped pot.
    const posted = hand(1, { preflop: [check(0), call(1, 100), fold(2), fold(3), fold(4), check(5)], flop: [check(5), check(0), check(1)] })
    posted.posts.push({ seat: 0, kind: 'post', amount: 100 })
    expect(flopSpot(posted)).toEqual({ potType: 'limped', flopPosition: 'multiway', role: 'limped' })
  })

  it('sees no flop when the hero folded before it, or it was never dealt', () => {
    expect(flopSpot(hand(4, { preflop: [...coVsBb.slice(0, 4), fold(4), call(5, 250)], flop: [check(5), check(2)] }))).toBeNull()
    expect(flopSpot(hand(2, { preflop: [...foldsExcept(2).slice(0, 2), raise(2, 250), fold(3), fold(4), fold(5)] }, { board: [] }))).toBeNull()
  })
})

describe('postflopRecord', () => {
  it('counts a flop won without a showdown towards WWSF only', () => {
    const r = postflopRecord(hand(2, { preflop: coVsBb, flop: [check(5), bet(2, 300), fold(5)] }, { won: 800, net: 550 }))!
    expect(r).toMatchObject({ showdown: false, won: true })
  })

  it('counts a split pot at showdown as won, though rake left the hero a little short', () => {
    const r = postflopRecord(
      hand(2, { preflop: coVsBb, flop: [check(5), check(2)], turn: [check(5), check(2)], river: [check(5), check(2)] }, { board: BOARD, won: 245, net: -5 })
    )!
    expect(r).toMatchObject({ showdown: true, won: true })
  })

  it('counts a lost showdown as a showdown not won', () => {
    const r = postflopRecord(
      hand(2, { preflop: coVsBb, flop: [check(5), check(2)], turn: [check(5), check(2)], river: [check(5), check(2)] }, { board: BOARD, won: 0, net: -250 })
    )!
    expect(r).toMatchObject({ showdown: true, won: false })
  })

  it('counts a fold on the turn or the river as a flop seen, neither a showdown nor won', () => {
    const turnFold = { flop: [check(5), check(2)], turn: [check(5), bet(2, 300), fold(5)] }
    const riverFold = { ...turnFold, turn: [check(5), check(2)], river: [bet(5, 300), fold(2)] }
    expect(postflopRecord(hand(5, { preflop: coVsBb, ...turnFold }, { board: [...FLOP, '9s'], net: -250 }))).toMatchObject({ showdown: false, won: false })
    expect(postflopRecord(hand(2, { preflop: coVsBb, ...riverFold }, { board: BOARD, net: -250 }))).toMatchObject({ showdown: false, won: false })
  })

  it('counts a fold on the flop as a flop seen, neither a showdown nor won', () => {
    const r = postflopRecord(hand(5, { preflop: coVsBb, flop: [check(5), bet(2, 300), fold(5)] }, { net: -250 }))!
    expect(r).toMatchObject({ showdown: false, won: false })
  })
})

describe('counting', () => {
  const won = { won: 600, net: 350 }
  const lost = { won: 0, net: -250 }
  const showdown = { flop: [check(5), check(2)], turn: [check(5), check(2)], river: [check(5), check(2)] }
  const hands = [
    hand(2, { preflop: coVsBb, ...showdown }, { board: BOARD, ...won }),
    hand(2, { preflop: coVsBb, ...showdown }, { board: BOARD, ...lost }),
    hand(2, { preflop: coVsBb, flop: [check(5), bet(2, 300), fold(5)] }, won),
    hand(5, { preflop: coVsBb, flop: [check(5), bet(2, 300), fold(5)] }, lost),
    // No flop for the hero: left out.
    hand(4, { preflop: [...coVsBb.slice(0, 4), fold(4), call(5, 250)], flop: [check(5), check(2)] }),
  ]

  it('counts WTSD and WWSF over flops seen, and W$SD over showdowns', () => {
    expect(countRecords(postflopRecords(hands))).toEqual({ flops: 4, showdowns: 2, showdownsWon: 1, flopsWon: 2 })
  })

  it('groups in table order and leaves out groups without a flop', () => {
    const records = postflopRecords(hands)
    expect(countBy(records, 'flopPosition').map(g => [g.group, g.counts.flops])).toEqual([['ip', 3], ['oop', 1]])
    expect(countBy(records, 'role').map(g => [g.group, g.counts.flops])).toEqual([['raiser', 3], ['caller', 1]])
    expect(countBy(records, 'potType').map(g => g.group)).toEqual(['srp'])
  })

  it('splits the results breakdown the same way, with every hand without a flop in its own group first', () => {
    const groups = breakdown(heroHands(hands), 'flopPosition')
    expect(groups.map(g => [g.key, g.hands])).toEqual([['noFlop', 1], ['ip', 3], ['oop', 1]])
    // The groups add up to the whole: +3.5 + −2.5 + +3.5 − 2.5 bb, and 0 for the hand without a flop.
    expect(groups.reduce((s, g) => s + (measured(g, 'totalBb') ?? 0), 0)).toBeCloseTo(2)
    expect(breakdown(heroHands(hands), 'potType').map(g => g.key)).toEqual(['noFlop', 'srp'])
  })
})
