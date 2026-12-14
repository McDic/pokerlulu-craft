import { describe, expect, it } from 'vitest'
import type { Action, HandHistory, Player, SeatResult } from '../format/handHistory'
import { allInEv, findAllIn } from './allIn'

const act = (seat: number, kind: Action['kind'], amount = 0, total = 0): Action => ({ seat, kind, amount, total, allIn: false })

function hand(o: {
  players: Array<Pick<Player, 'seat' | 'cards'>>
  invested: Record<number, number>
  won?: Record<number, number>
  preflop?: Action[]
  flop?: Action[]
  board: string[]
  rake?: number
}): HandHistory {
  const results: SeatResult[] = o.players.map(p => {
    const invested = o.invested[p.seat] ?? 0
    const won = o.won?.[p.seat] ?? 0
    return { seat: p.seat, invested, returned: 0, won, net: won - invested }
  })
  return {
    id: 'h', gameId: 'g', tableIdx: 0, tableNo: null, handNum: 1, startedAt: 0, gameMode: 2,
    bettingRule: 'no-limit', sb: 50, bb: 100, bombPot: false, buttonSeat: 0, heroSeat: 1,
    players: o.players.map(p => ({ ...p, uid: `u${p.seat}`, name: '', position: null, stack: 10_000 })),
    posts: [],
    streets: { preflop: o.preflop ?? [], flop: o.flop ?? [], turn: [], river: [] },
    runs: [{ board: o.board, winners: [] }],
    results,
    rake: o.rake ?? 0,
  }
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
})
