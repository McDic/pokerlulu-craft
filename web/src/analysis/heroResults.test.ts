import { describe, expect, it } from 'vitest'
import { headline, heroHands } from './heroResults'
import type { HandHistory } from '../format/handHistory'
import { testHand } from '../test/hands'

function hand(
  id: string,
  o: { net: number; won?: number; rake?: number; fee?: number; jackpot?: number; bb?: number; at?: number; source?: string }
): HandHistory {
  const bb = o.bb ?? 100
  const won = o.won ?? Math.max(0, o.net)
  const villainWon = o.won === undefined && o.net < 0 ? -o.net : 0
  return testHand({
    id,
    startedAt: o.at ?? 1_000,
    source: o.source ?? 'a.txt',
    sb: bb / 2,
    bb,
    heroSeat: 1,
    results: [
      { seat: 1, invested: won - o.net, returned: 0, won, net: o.net, jackpot: o.jackpot ?? 0 },
      { seat: 2, invested: 0, returned: 0, won: villainWon, net: villainWon, jackpot: 0 },
    ],
    rake: o.rake ?? 0,
    jackpotFee: o.fee ?? 0,
  })
}

describe('heroHands', () => {
  it('charges the hero rake only from pots the hero won, in proportion to the share won', () => {
    const [won, lost] = heroHands([hand('w', { net: 450, won: 1_000, rake: 50 }), hand('l', { net: -300, rake: 20 })])
    expect(won.rakePaid).toBe(50)
    expect(lost.rakePaid).toBe(0)
  })

  it('charges the jackpot fee the same way, and keeps jackpot payouts out of net', () => {
    const [won] = heroHands([hand('w', { net: 430, won: 1_000, rake: 50, fee: 20, jackpot: 9_000 })])
    expect(won.jackpotFeePaid).toBe(20)
    expect(won.jackpot).toBe(9_000)
    expect(won.net).toBe(430)
  })
})

describe('headline', () => {
  it('rebuilds net, bb/100 and rake across stakes', () => {
    const stats = headline(
      heroHands([
        hand('a', { net: 1_000, won: 1_500, rake: 50, bb: 100, at: 1 }),
        hand('b', { net: -400, bb: 200, at: 2, source: 'b.txt' }),
        hand('c', { net: 0, bb: 100, at: 3 }),
        hand('d', { net: 200, won: 400, rake: 0, bb: 100, at: 4 }),
      ])
    )
    expect(stats.hands).toBe(4)
    expect(stats.sessions).toBe(2)
    expect(stats.netChips).toBe(800)
    expect(stats.netBb).toBe(10)
    expect(stats.bb100).toBeCloseTo(250)
    expect(stats.rakeChips).toBe(50)
    expect(stats.bb100BeforeRake).toBeCloseTo(((10 + 0.5) / 4) * 100)
    expect(stats.stakes.map(s => `${s.sb}/${s.bb}:${s.hands}`)).toEqual(['50/100:3', '100/200:1'])
    expect(stats.firstAt).toBe(1)
    expect(stats.lastAt).toBe(4)
    expect(stats.jackpots).toBe(0)
  })

  it('counts the jackpot fee as a cost and jackpot payouts on their own, each hand at its stake', () => {
    const stats = headline(
      heroHands([
        hand('a', { net: 470, won: 500, fee: 20, bb: 100 }),
        hand('b', { net: -100, jackpot: 5_000, bb: 100 }),
        hand('c', { net: 0, jackpot: 1_000, bb: 200 }),
      ])
    )
    expect(stats.netChips).toBe(370)
    expect(stats.jackpotFeeChips).toBe(20)
    expect(stats.jackpotFeeBb).toBe(0.2)
    expect(stats.jackpots).toBe(2)
    expect(stats.jackpotChips).toBe(6_000)
    expect(stats.jackpotBb).toBe(55)
    // The payouts are in none of the rates.
    expect(stats.bb100).toBeCloseTo((3.7 / 3) * 100)
  })
})
