import { describe, expect, it } from 'vitest'
import type { Action, HandHistory, Position } from '../format/handHistory'
import { breakdown, interval95, measured, potBucket, wentToShowdown } from './breakdowns'
import { buildTimeline, heroHands } from './heroResults'
import { buildProfitFigure } from '../visualization/profitGraph'
import i18n from '../i18n'

const fold = (seat: number): Action => ({ seat, kind: 'fold', amount: 0, total: 0, allIn: false })

/** The hero (seat 1) against one opponent (seat 2). */
function hand(
  id: string,
  o: { net: number; bb?: number; position?: Position; rake?: number; folds?: number[]; at?: number }
): HandHistory {
  const bb = o.bb ?? 100
  const won = Math.max(0, o.net)
  return {
    id,
    gameId: 'g',
    tableIdx: 0,
    tableNo: null,
    handNum: 1,
    startedAt: o.at ?? Date.UTC(2026, 11, 1, 12),
    gameMode: 2,
    bettingRule: 'no-limit',
    sb: bb / 2,
    bb,
    bombPot: false,
    buttonSeat: 2,
    heroSeat: 1,
    players: [
      { seat: 1, uid: 'me', name: 'me', position: o.position ?? 'BTN', stack: 100 * bb, cards: null },
      { seat: 2, uid: 'v', name: 'v', position: 'BB', stack: 100 * bb, cards: null },
    ],
    posts: [],
    streets: { preflop: (o.folds ?? []).map(fold), flop: [], turn: [], river: [] },
    runs: [{ board: [], winners: [] }],
    results: [
      { seat: 1, invested: won - o.net, returned: 0, won, net: o.net },
      { seat: 2, invested: won, returned: 0, won: o.net < 0 ? -o.net : 0, net: -o.net },
    ],
    rake: o.rake ?? 0,
  }
}

describe('breakdown', () => {
  it('converts each hand at its own stake, so a big stake does not outweigh a small one', () => {
    // +10 bb at 50/100 and −1 bb at 5,000/10,000: in chips the second dominates (−9,000 in total),
    // in big blinds the two hands count alike: +9 bb over 2 hands, 450 bb/100.
    const [group] = breakdown(heroHands([hand('a', { net: 1_000, bb: 100 }), hand('b', { net: -10_000, bb: 10_000 })]), 'position')
    expect(group).toMatchObject({ key: 'BTN', hands: 2, netBb: 9 })
    expect(measured(group, 'bb100')).toBe(450)
    expect(measured(group, 'totalBb')).toBe(9)
  })

  it('gives a 95% interval from the spread of per-hand results', () => {
    // Per-hand results 1 and 3 bb: mean 2, sample sd √2.
    const [group] = breakdown(heroHands([hand('a', { net: 100 }), hand('b', { net: 300 })]), 'position')
    expect(group.sdBb).toBeCloseTo(Math.SQRT2)
    expect(interval95(group, 'bb100')).toBeCloseTo((1.96 * Math.SQRT2 * 100) / Math.SQRT2)
    expect(interval95(group, 'totalBb')).toBeCloseTo(1.96 * Math.SQRT2 * Math.SQRT2)
    // One hand has no spread to measure.
    expect(breakdown(heroHands([hand('c', { net: 100 })]), 'position')[0].sdBb).toBeNull()
  })

  it('orders positions from first to act to the big blind, and stakes from small to big', () => {
    const heroes = heroHands([
      hand('a', { net: 1, position: 'BB', bb: 200 }),
      hand('b', { net: 1, position: 'CO', bb: 100 }),
      hand('c', { net: 1, position: 'LJ', bb: 1_000 }),
    ])
    expect(breakdown(heroes, 'position').map(g => g.key)).toEqual(['LJ', 'CO', 'BB'])
    expect(breakdown(heroes, 'stake').map(g => g.key)).toEqual(['50/100', '100/200', '500/1000'])
  })

  it('counts rake paid in big blinds of each hand', () => {
    const [group] = breakdown(heroHands([hand('a', { net: 980, rake: 20 })]), 'stake')
    expect(group.rakeBb).toBeCloseTo(0.2)
    expect(measured(group, 'bb100', true)).toBeCloseTo(20)
  })
})

describe('potBucket', () => {
  it('starts a new bucket at each edge, with the last from the rake cap', () => {
    expect([0, 4.99, 5, 19.9, 20, 499, 500, 5_000].map(potBucket)).toEqual([0, 0, 1, 2, 3, 6, 7, 7])
  })
})

describe('wentToShowdown', () => {
  it('needs the hero and at least one opponent still in at the end', () => {
    expect(wentToShowdown(hand('a', { net: 100 }))).toBe(true)
    expect(wentToShowdown(hand('b', { net: 100, folds: [2] }))).toBe(false)
    expect(wentToShowdown(hand('c', { net: -50, folds: [1] }))).toBe(false)
  })
})

describe('profit graph, showdown view', () => {
  it('splits the net line into showdown and non-showdown parts that add up to it', () => {
    const heroes = heroHands([
      hand('a', { net: 500 }),
      hand('b', { net: -100, folds: [1] }),
      hand('c', { net: 150, folds: [2] }),
      hand('d', { net: -200 }),
    ])
    const fig = buildProfitFigure(buildTimeline(heroes, []), 'bb', i18n.t, 'showdown')
    const last = (name: string) => {
      const trace = fig.traces.find(d => d.name === name) as { y: number[] }
      return trace.y[trace.y.length - 1]
    }
    expect(last('Showdown')).toBe(3)
    expect(last('Non-showdown')).toBe(0.5)
    expect(last('Net won (rebuilt)')).toBe(3.5)
  })
})
