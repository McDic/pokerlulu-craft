import { describe, expect, it } from 'vitest'
import { buildTimeline, headline, heroHands } from './heroResults'
import type { HandHistory, ReportedHand } from '../format/handHistory'

function hand(id: string, o: { net: number; won?: number; rake?: number; bb?: number; at?: number }): HandHistory {
  const bb = o.bb ?? 100
  const won = o.won ?? Math.max(0, o.net)
  const villainWon = o.won === undefined && o.net < 0 ? -o.net : 0
  return {
    id,
    gameId: 'g',
    tableIdx: 0,
    tableNo: null,
    handNum: 1,
    startedAt: o.at ?? 1_000,
    gameMode: 2,
    bettingRule: 'no-limit',
    sb: bb / 2,
    bb,
    bombPot: false,
    buttonSeat: 0,
    heroSeat: 1,
    players: [],
    posts: [],
    streets: { preflop: [], flop: [], turn: [], river: [] },
    runs: [],
    results: [
      { seat: 1, invested: won - o.net, returned: 0, won, net: o.net },
      { seat: 2, invested: 0, returned: 0, won: villainWon, net: villainWon },
    ],
    rake: o.rake ?? 0,
  }
}

function reported(id: string, profit: number, at: number, bb = 100): ReportedHand {
  return {
    id, at, gameId: 'g', tableNo: 1, handNum: 1, sb: bb / 2, bb, position: null, hole: null,
    pot: null, profit, ev: profit, equity: null, runs: 1,
  }
}

describe('heroHands', () => {
  it('charges the hero rake only from pots the hero won, in proportion to the share won', () => {
    const [won, lost] = heroHands([hand('w', { net: 450, won: 1_000, rake: 50 }), hand('l', { net: -300, rake: 20 })])
    expect(won.rakePaid).toBe(50)
    expect(lost.rakePaid).toBe(0)
  })

  it('skips hands without an identified hero', () => {
    expect(heroHands([{ ...hand('x', { net: 1 }), heroSeat: null }])).toEqual([])
  })
})

describe('buildTimeline', () => {
  it('puts rebuilt and reported hands on one axis, joined by id, ordered by time', () => {
    const tl = buildTimeline(heroHands([hand('b', { net: 1, at: 2_000 }), hand('z', { net: 1, at: 9_000 })]), [
      reported('a', 5, 1_000),
      reported('b', 1, 2_500),
      reported('c', -5, 3_000),
    ])
    expect(tl.map(e => [e.id, !!e.hero, !!e.reported])).toEqual([
      ['a', false, true],
      ['b', true, true],
      ['c', false, true],
      ['z', true, false],
    ])
  })
})

describe('headline', () => {
  it('rebuilds net, bb/100 and rake across stakes from hand histories only', () => {
    const stats = headline(
      buildTimeline(
        heroHands([
          hand('a', { net: 1_000, won: 1_500, rake: 50, bb: 100, at: 1 }),
          hand('b', { net: -400, bb: 200, at: 2 }),
          hand('c', { net: 0, bb: 100, at: 3 }),
          hand('d', { net: 200, won: 400, rake: 0, bb: 100, at: 4 }),
        ]),
        // A reported-only hand: counted as known, never in the rebuilt numbers.
        [reported('e', 99_999, 5)]
      )
    )
    expect(stats.hands).toBe(4)
    expect(stats.totalHands).toBe(5)
    expect(stats.netChips).toBe(800)
    expect(stats.netBb).toBe(10)
    expect(stats.bb100).toBeCloseTo(250)
    expect(stats.rakeChips).toBe(50)
    expect(stats.bb100BeforeRake).toBeCloseTo(((10 + 0.5) / 4) * 100)
    expect(stats.stakes.map(s => `${s.sb}/${s.bb}:${s.hands}`)).toEqual(['50/100:3', '100/200:1'])
    expect(stats.firstAt).toBe(1)
    expect(stats.lastAt).toBe(4)
    expect(stats.reference).toEqual({ hands: 1, chips: 99_999, bb: 999.99, bb100: 99_999 })
    expect(stats.overlap).toBeNull()
  })

  it('compares against Pokerlulu over all its hands, and like for like over the shared ones', () => {
    const stats = headline(
      buildTimeline(
        heroHands([hand('a', { net: 90, won: 190, rake: 10, at: 1 }), hand('b', { net: -100, at: 2 }), hand('c', { net: 50, at: 3 })]),
        [reported('a', 100, 1), reported('b', -100, 2), reported('x', 300, 4)]
      )
    )
    expect(stats.reference).toMatchObject({ hands: 3, chips: 300 })
    expect(stats.overlap).toEqual({ hands: 2, pokerluluChips: 0, oursChips: -10, mismatchedHands: 1 })
  })
})
