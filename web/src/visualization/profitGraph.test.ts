import { describe, expect, it } from 'vitest'
import type { AllInResult } from '../analysis/allIn'
import type { HeroHand } from '../analysis/heroResults'
import i18n from '../i18n'
import { testHand } from '../test/hands'
import { buildProfitFigure, chipUnit } from './profitGraph'

function entry(id: string, net: number, rakePaid = 0): HeroHand {
  return { hand: testHand({ id }), net, rakePaid, jackpotFeePaid: 0, jackpot: 0 }
}

describe('profit graph, all-in EV view', () => {
  const heroes = [entry('a', 500), entry('b', -100), entry('c', -300)]
  const last = (fig: ReturnType<typeof buildProfitFigure>, name: string) => {
    const trace = fig.traces.find(d => d.name === name) as { y: number[] } | undefined
    return trace?.y[trace.y.length - 1]
  }

  it('replaces all-in hands with their EV', () => {
    const allIn = new Map<string, AllInResult>([
      ['a', { ev: 210, equity: 0.6 }],
      ['c', { ev: 90, equity: 0.55 }],
    ])
    const fig = buildProfitFigure(heroes, 'bb', i18n.t, 'ev', allIn)
    expect(last(fig, 'Net won (rebuilt)')).toBe(1)
    // 2.1 + (−1, not an all-in) + 0.9
    expect(last(fig, 'All-in EV (rebuilt)')).toBe(2)
    expect(fig.traces).toHaveLength(2)
  })

  it('draws no EV line until the equity is worked out', () => {
    const fig = buildProfitFigure(heroes, 'bb', i18n.t, 'ev', null)
    expect(last(fig, 'All-in EV (rebuilt)')).toBeUndefined()
    expect(last(fig, 'Net won (rebuilt)')).toBe(1)
  })
})

describe('profit graph, rake view', () => {
  type Trace = { name: string; y: number[]; customdata: string[][] }
  const trace = (fig: ReturnType<typeof buildProfitFigure>, name: string) =>
    fig.traces.find(d => d.name === name) as unknown as Trace

  it('draws the net line, and the line before rake with the rake given back', () => {
    const fig = buildProfitFigure([entry('a', 480, 20), entry('b', -100)], 'bb', i18n.t)
    expect(trace(fig, 'Net won (rebuilt)').y).toEqual([4.8, 3.8])
    expect(trace(fig, 'Before rake (rebuilt)').y).toEqual([5, 4])
    expect(fig.traces).toHaveLength(2)
  })

  it('counts a chip axis in the unit the language writes big numbers in, with exact tooltips', () => {
    const big = (id: string, net: number): HeroHand => {
      const e = entry(id, net)
      return { ...e, hand: { ...e.hand, sb: 25_000_000, bb: 50_000_000 } }
    }
    const timeline = [big('a', 150_000_000_000), big('b', 37_654_321_000)]
    const en = buildProfitFigure(timeline, 'chips', i18n.t, 'rake', null, 'en')
    expect(en.layout.yaxis?.ticksuffix).toBe('B')
    const [first, second] = trace(en, 'Net won (rebuilt)').y
    expect(first).toBe(150)
    expect(second).toBeCloseTo(187.654321, 9)
    expect(trace(en, 'Net won (rebuilt)').customdata[1].slice(2)).toEqual(['+37,654,321,000', '187,654,321,000'])
    expect(trace(en, 'Net won (rebuilt)').customdata[1][1]).toBe('25M/50M')
    expect((en.traces[0] as { hovertemplate: string }).hovertemplate).toContain('%{x:,}')

    const ko = buildProfitFigure(timeline, 'chips', i18n.t, 'rake', null, 'ko')
    expect(ko.layout.yaxis?.ticksuffix).toBe('억')
    expect(trace(ko, 'Net won (rebuilt)').y[1]).toBeCloseTo(1876.54321, 4)
    expect(trace(ko, 'Net won (rebuilt)').customdata[1][1]).toBe('2500만/5000만')

    // In bb the axis is plain, and the tooltip keeps two decimals.
    const bb = buildProfitFigure(timeline, 'bb', i18n.t, 'rake', null, 'en')
    expect(bb.layout.yaxis?.ticksuffix).toBe('')
    expect(trace(bb, 'Net won (rebuilt)').customdata[1].slice(2)).toEqual(['+753.09', '3,753.09'])
  })
})

describe('chipUnit', () => {
  it.each([
    [187_654_321_000, 'en', 1e9, 'B'],
    [5_000_000, 'en', 1e6, 'M'],
    [999, 'en', 1, ''],
    [187_654_321_000, 'ko', 1e8, '억'],
    [3_000_000_000_000, 'ko', 1e12, '조'],
    [50_000, 'ko', 1e4, '만'],
    [9_000, 'ko', 1e3, '천'],
    [999, 'ko', 1, ''],
  ])('%d in %s counts in %d (%s)', (max, lang, scale, suffix) => {
    expect(chipUnit(max, lang)).toEqual({ scale, suffix })
  })
})

describe('profit graph, many hands', () => {
  it('draws far more hands than a function call can take arguments', () => {
    // 150k hands put 300k points in the rake view; spread into Math.max, that overflows the stack.
    const hand = testHand({ id: 'x' })
    const heroes = Array.from({ length: 150_000 }, (_, i): HeroHand => ({ hand, net: i % 2 ? 100 : -90, rakePaid: 2, jackpotFeePaid: 0, jackpot: 0 }))
    const fig = buildProfitFigure(heroes, 'chips', i18n.t, 'rake', null, 'en')
    expect((fig.traces[0] as { y: number[] }).y).toHaveLength(150_000)
  })
})

