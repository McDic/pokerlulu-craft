import { describe, expect, it } from 'vitest'
import type { Action, HandHistory, Position } from '../format/handHistory'
import { countByCell, countByPosition, countRecords, preflopRecord, preflopRecords } from './preflop'

const fold = (seat: number): Action => ({ seat, kind: 'fold', amount: 0, total: 0, allIn: false })
const check = (seat: number): Action => ({ seat, kind: 'check', amount: 0, total: 0, allIn: false })
const call = (seat: number, total: number): Action => ({ seat, kind: 'call', amount: total, total, allIn: false })
const raise = (seat: number, total: number): Action => ({ seat, kind: 'raise', amount: total, total, allIn: false })

/** Six-handed: seat 0 LJ, 1 HJ, 2 CO, 3 BTN, 4 SB, 5 BB. The hero sits in `hero`. */
const POSITIONS: Position[] = ['LJ', 'HJ', 'CO', 'BTN', 'SB', 'BB']
function hand(hero: number, preflop: Action[], cards = ['As', 'Kd'], extra: Partial<HandHistory> = {}): HandHistory {
  return {
    id: `h${Math.random()}`, gameId: 'g', tableIdx: 0, tableNo: null, handNum: 1, startedAt: 0, gameMode: 2,
    bettingRule: 'no-limit', sb: 50, bb: 100, bombPot: false, buttonSeat: 3, heroSeat: hero,
    players: POSITIONS.map((position, seat) => ({
      seat, uid: `u${seat}`, name: '', position, stack: 10_000, cards: seat === hero ? cards : null,
    })),
    posts: [{ seat: 4, kind: 'sb', amount: 50 }, { seat: 5, kind: 'bb', amount: 100 }],
    streets: { preflop, flop: [], turn: [], river: [] },
    runs: [{ board: [], winners: [] }],
    results: [],
    rake: 0,
    ...extra,
  }
}

describe('preflopRecord', () => {
  it('counts an open raise as VPIP, PFR and RFI', () => {
    const r = preflopRecord(hand(2, [fold(0), fold(1), raise(2, 250), fold(3), fold(4), fold(5)]))!
    expect(r).toMatchObject({ position: 'CO', vpip: true, pfr: true, rfiChance: true, rfi: true, threeBetChance: false })
  })

  it('counts an open limp as VPIP but not PFR or RFI', () => {
    const r = preflopRecord(hand(0, [call(0, 100), fold(1), fold(2), fold(3), fold(4), check(5)]))!
    expect(r).toMatchObject({ vpip: true, pfr: false, rfiChance: true, rfi: false })
  })

  it('does not count checking the big blind as voluntary', () => {
    const r = preflopRecord(hand(5, [fold(0), fold(1), fold(2), fold(3), call(4, 100), check(5)]))!
    expect(r).toMatchObject({ position: 'BB', vpip: false, pfr: false, rfiChance: false })
  })

  it('leaves out a walk: the hero had no decision', () => {
    expect(preflopRecord(hand(5, [fold(0), fold(1), fold(2), fold(3), fold(4)]))).toBeNull()
  })

  it('finds a 3-bet chance facing a single raise, and the 3-bet', () => {
    const r = preflopRecord(hand(3, [fold(0), raise(1, 250), fold(2), raise(3, 800), fold(4), fold(5), fold(1)]))!
    expect(r).toMatchObject({ rfiChance: false, threeBetChance: true, threeBet: true, pfr: true, foldTo3BetChance: false })
  })

  it('counts a flat call of a raise as a missed 3-bet', () => {
    const r = preflopRecord(hand(3, [raise(0, 250), fold(1), fold(2), call(3, 250), fold(4), fold(5)]))!
    expect(r).toMatchObject({ vpip: true, pfr: false, threeBetChance: true, threeBet: false })
  })

  it('gives no 3-bet chance facing a 3-bet already', () => {
    const r = preflopRecord(hand(3, [raise(0, 250), raise(1, 800), fold(2), fold(3), fold(4), fold(5)]))!
    expect(r).toMatchObject({ vpip: false, threeBetChance: false })
  })

  it('counts a limp, then a re-raise of the raise behind, as a 3-bet', () => {
    const r = preflopRecord(hand(0, [call(0, 100), raise(1, 400), fold(2), fold(3), fold(4), fold(5), raise(0, 1_200), fold(1)]))!
    expect(r).toMatchObject({ rfiChance: true, rfi: false, threeBetChance: true, threeBet: true })
  })

  it('finds fold to 3-bet after the hero opened and was re-raised once', () => {
    const folded = preflopRecord(hand(2, [fold(0), fold(1), raise(2, 250), raise(3, 800), fold(4), fold(5), fold(2)]))!
    expect(folded).toMatchObject({ rfi: true, foldTo3BetChance: true, foldTo3Bet: true })
    const called = preflopRecord(hand(2, [fold(0), fold(1), raise(2, 250), raise(3, 800), fold(4), fold(5), call(2, 800)]))!
    expect(called).toMatchObject({ foldTo3BetChance: true, foldTo3Bet: false })
  })

  it('gives no fold-to-3-bet chance when a 4-bet came in between', () => {
    const r = preflopRecord(hand(1, [raise(0, 250), raise(1, 800), raise(2, 2_000), fold(3), fold(4), fold(5), fold(0), fold(1)]))!
    expect(r).toMatchObject({ threeBet: true, foldTo3BetChance: false })
  })

  it('leaves out bomb pots, which have no preflop betting', () => {
    expect(preflopRecord(hand(0, [check(0)], undefined, { bombPot: true }))).toBeNull()
  })
})

describe('counts', () => {
  const records = preflopRecords([
    hand(2, [fold(0), fold(1), raise(2, 250), fold(3), fold(4), fold(5)], ['As', 'Ks']),
    hand(2, [fold(0), fold(1), fold(2), fold(3), raise(4, 300), fold(5)], ['7d', '2s']),
    hand(5, [fold(0), fold(1), fold(2), fold(3), fold(4)]),
    hand(5, [raise(0, 250), fold(1), fold(2), fold(3), fold(4), call(5, 250)], ['Ah', 'Kh']),
  ])

  it('skips the walk', () => {
    expect(records).toHaveLength(3)
  })

  it('totals by position, in table order', () => {
    expect(countByPosition(records).map(r => [r.position, r.counts.hands, r.counts.vpip, r.counts.rfiChances])).toEqual([
      ['CO', 2, 1, 2],
      ['BB', 1, 1, 0],
    ])
    expect(countRecords(records)).toMatchObject({ hands: 3, vpip: 2, pfr: 1, rfiChances: 2, rfi: 1, threeBetChances: 1 })
  })

  it('totals by starting hand', () => {
    const grid = countByCell(records)
    expect(grid[0][1]).toMatchObject({ hands: 2, vpip: 2, pfr: 1 })
    expect(grid[12][7]).toMatchObject({ hands: 1, vpip: 0 })
  })
})
