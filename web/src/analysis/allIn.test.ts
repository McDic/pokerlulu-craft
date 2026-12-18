import { describe, expect, it } from 'vitest'
import type { Action, HandHistory, Player, SeatResult } from '../format/handHistory'
import { allInEv, collectAllIns, findAllIn } from './allIn'
import { testHand } from '../test/hands'

const act = (seat: number, kind: Action['kind'], amount = 0, total = 0): Action => ({ seat, kind, amount, total, allIn: false })

function hand(o: {
  players: Array<Pick<Player, 'seat' | 'cards'>>
  invested: Record<number, number>
  won?: Record<number, number>
  preflop?: Action[]
  flop?: Action[]
  board: string[]
  rake?: number
  fee?: number
}): HandHistory {
  const results: SeatResult[] = o.players.map(p => {
    const invested = o.invested[p.seat] ?? 0
    const won = o.won?.[p.seat] ?? 0
    return { seat: p.seat, invested, returned: 0, won, net: won - invested, jackpot: 0 }
  })
  return testHand({
    heroSeat: 1,
    players: o.players.map(p => ({ ...p, name: `Player${p.seat}`, position: null, stack: 10_000 })),
    streets: { preflop: o.preflop ?? [], flop: o.flop ?? [], turn: [], river: [] },
    board: o.board,
    results,
    rake: o.rake ?? 0,
    jackpotFee: o.fee ?? 0,
  })
}

const RUNOUT = ['2c', '7h', '9d', 'Jc', '3s']

describe('findAllIn', () => {
  it('finds a preflop all-in run out to the river, hero first', () => {
    const o = findAllIn(hand({
      players: [{ seat: 0, cards: ['Kc', 'Kd'] }, { seat: 1, cards: ['As', 'Ad'] }],
      invested: { 0: 1_000, 1: 1_000 },
      preflop: [act(1, 'raise', 1_000, 1_000), act(0, 'call', 1_000, 1_000)],
      board: RUNOUT,
      rake: 40,
    }))
    expect(o.kind).toBe('spot')
    if (o.kind !== 'spot') return
    expect(o.spot.street).toBe('preflop')
    expect(o.spot.seats).toEqual([1, 0])
    expect(o.spot.equity).toEqual({ hands: [['As', 'Ad'], ['Kc', 'Kd']], board: [], pots: [[0, 1]] })
    expect(o.spot.pots).toEqual([{ amount: 2_000, eligible: [0, 1] }])
    expect(o.spot.rakeFraction).toBeCloseTo(0.02)
  })

  it('cuts the board where the money went in', () => {
    const o = findAllIn(hand({
      players: [{ seat: 0, cards: ['Kc', 'Kd'] }, { seat: 1, cards: ['As', 'Ad'] }],
      invested: { 0: 1_000, 1: 1_000 },
      preflop: [act(1, 'call', 100, 100), act(0, 'check')],
      flop: [act(1, 'bet', 900, 900), act(0, 'call', 900, 900)],
      board: RUNOUT,
    }))
    expect(o.kind === 'spot' && o.spot.equity.board).toEqual(['2c', '7h', '9d'])
  })

  it('builds side pots from what each seat put in, folded chips included', () => {
    // Seat 2 is all in for 300; seats 0 and 1 go on to 1,000; seat 3 folded after putting in 100.
    const o = findAllIn(hand({
      players: [
        { seat: 0, cards: ['Kc', 'Kd'] },
        { seat: 1, cards: ['As', 'Ad'] },
        { seat: 2, cards: ['Qh', 'Qs'] },
        { seat: 3, cards: null },
      ],
      invested: { 0: 1_000, 1: 1_000, 2: 300, 3: 100 },
      preflop: [act(3, 'call', 100, 100), act(2, 'raise', 300, 300), act(1, 'raise', 1_000, 1_000), act(3, 'fold'), act(0, 'call', 1_000, 1_000)],
      board: RUNOUT,
    }))
    expect(o.kind).toBe('spot')
    if (o.kind !== 'spot') return
    expect(o.spot.seats).toEqual([1, 0, 2])
    expect(o.spot.pots).toEqual([
      { amount: 1_000, eligible: [0, 1, 2] }, // 300 × 3 + seat 3's dead 100
      { amount: 1_400, eligible: [0, 1] },
    ])
    expect(o.spot.equity.pots).toEqual([[0, 1, 2], [0, 1]])
  })

  it('leaves hands without a runout, or with an unseen opponent, as played', () => {
    const base = {
      players: [{ seat: 0, cards: ['Kc', 'Kd'] }, { seat: 1, cards: ['As', 'Ad'] }],
      invested: { 0: 1_000, 1: 1_000 },
      board: RUNOUT,
    }
    // The last action was on the river: nothing was left to deal.
    const river = hand({ ...base, preflop: [act(1, 'call', 100, 100)] })
    river.streets.river = [act(1, 'bet', 900, 900), act(0, 'call', 900, 900)]
    expect(findAllIn(river).kind).toBe('none')
    // The opponent folded.
    expect(findAllIn(hand({ ...base, preflop: [act(1, 'raise', 1_000, 1_000), act(0, 'fold')] })).kind).toBe('none')
    // The opponent's cards were never shown.
    expect(findAllIn(hand({ ...base, players: [{ seat: 0, cards: null }, base.players[1]], preflop: [act(1, 'raise', 1_000, 1_000)] })).kind).toBe('unknownCards')
  })
})

describe('allInEv', () => {
  it('takes the hero share of each pot, less rake, minus what the hero put in', () => {
    const o = findAllIn(hand({
      players: [{ seat: 0, cards: ['Kc', 'Kd'] }, { seat: 1, cards: ['As', 'Ad'] }, { seat: 2, cards: ['Qh', 'Qs'] }],
      invested: { 0: 1_000, 1: 1_000, 2: 300 },
      preflop: [act(2, 'raise', 300, 300), act(1, 'raise', 1_000, 1_000), act(0, 'call', 1_000, 1_000)],
      board: RUNOUT,
      rake: 46, // 2% of 2,300
    }))
    if (o.kind !== 'spot') throw new Error('expected a spot')
    // The hero holds 60% of the 900 main pot and 70% of the 1,400 side pot: 1,520 of 2,300.
    const { ev, equity } = allInEv(o.spot, [[0.6, 0.25, 0.15], [0.7, 0.3, 0]])
    expect(equity).toBeCloseTo(1_520 / 2_300)
    expect(ev).toBeCloseTo(1_520 * 0.98 - 1_000)
  })

  it('measures equity and the share won on the pots the hero could win', () => {
    // The hero (seat 1) is all in for 300; seats 0 and 2 build a 1,400 side pot the hero is not in.
    const spotWith = (won: number) => {
      const o = findAllIn(hand({
        players: [{ seat: 0, cards: ['Kc', 'Kd'] }, { seat: 1, cards: ['As', 'Ad'] }, { seat: 2, cards: ['Qh', 'Qs'] }],
        invested: { 0: 1_000, 1: 300, 2: 1_000 },
        won: { 1: won },
        preflop: [act(1, 'raise', 300, 300), act(2, 'raise', 1_000, 1_000), act(0, 'call', 1_000, 1_000)],
        board: RUNOUT,
        rake: 46, // 2% of 2,300
      }))
      if (o.kind !== 'spot') throw new Error('expected a spot')
      return o.spot
    }
    // Main pot 900 (all three), side pot 1,400 (seats 0 and 2). The hero is index 0.
    const shares = [[0.5, 0.3, 0.2], [0, 0.6, 0.4]]
    // Half of the main pot is half of everything the hero could win, not 450 of 2,300.
    expect(allInEv(spotWith(882), shares).equity).toBeCloseTo(0.5)
    // The whole main pot after its 2% of rake is everything: the side pot does not count against it.
    expect(allInEv(spotWith(882), shares).shareWon).toBeCloseTo(1)
    expect(allInEv(spotWith(441), shares).shareWon).toBeCloseTo(0.5)
    expect(allInEv(spotWith(0), shares).shareWon).toBe(0)
    // Rake not split exactly in proportion never takes the share over 1.
    expect(allInEv(spotWith(890), shares).shareWon).toBe(1)
  })

  it('leaves a side pot only the hero is in out of equity and the share won, not out of the EV', () => {
    // Seat 2 shoves 300; the hero raises to 1,000 and seat 0 calls, then folds to the hero's flop
    // bet. The 1,400 over seat 2's 300 is the hero's alone: the 900 main pot is the contest.
    const spotWith = (won: number) => {
      const o = findAllIn(hand({
        players: [{ seat: 0, cards: null }, { seat: 1, cards: ['7c', '2d'] }, { seat: 2, cards: ['As', 'Ad'] }],
        invested: { 0: 1_000, 1: 1_000, 2: 300 },
        won: { 1: won },
        preflop: [act(2, 'raise', 300, 300), act(1, 'raise', 1_000, 1_000), act(0, 'call', 1_000, 1_000)],
        flop: [act(1, 'bet', 2_000, 2_000), act(0, 'fold')],
        board: RUNOUT,
        rake: 46, // 2% of 2,300
      }))
      if (o.kind !== 'spot') throw new Error('expected a spot')
      return o.spot
    }
    expect(spotWith(0).pots).toEqual([{ amount: 900, eligible: [0, 1] }, { amount: 1_400, eligible: [0] }])
    const shares = [[0.08, 0.92], [1, 0]]
    // Lost: the side pot back (1,372 after rake) and nothing of the main pot.
    const lost = allInEv(spotWith(1_372), shares)
    expect(lost.equity).toBeCloseTo(0.08)
    expect(lost.shareWon).toBe(0)
    expect(lost.ev).toBeCloseTo((0.08 * 900 + 1_400) * 0.98 - 1_000)
    // Won: both pots, 2,254 after rake.
    expect(allInEv(spotWith(2_254), shares).shareWon).toBeCloseTo(1)
  })
})

describe('collectAllIns', () => {
  it('collects the spots and counts the all-ins it cannot work out', () => {
    const base = {
      invested: { 0: 1_000, 1: 1_000 },
      preflop: [act(0, 'raise', 1_000, 1_000), act(1, 'call', 900, 1_000)],
      board: RUNOUT,
    }
    const shown = hand({ ...base, players: [{ seat: 0, cards: ['Kc', 'Kd'] }, { seat: 1, cards: ['As', 'Ad'] }] })
    const hidden = hand({ ...base, players: [{ seat: 0, cards: null }, { seat: 1, cards: ['As', 'Ad'] }] })
    const folded = hand({ ...base, preflop: [act(0, 'raise', 1_000, 1_000), act(1, 'fold')], players: [{ seat: 0, cards: null }, { seat: 1, cards: ['As', 'Ad'] }] })
    const { spots, unknown } = collectAllIns([shown, hidden, folded])
    expect(spots.map(s => s.handId)).toEqual([shown.id])
    expect(unknown).toBe(1)
  })
})
