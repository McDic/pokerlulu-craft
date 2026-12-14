import { describe, expect, it } from 'vitest'
import type { AllInResult } from '../analysis/allIn'
import type { TimelineEntry } from '../analysis/heroResults'
import type { HandHistory, ReportedHand } from '../format/handHistory'
import i18n from '../i18n'
import { buildProfitFigure, chipUnit } from './profitGraph'

function entry(id: string, net: number, reportedEv: number): TimelineEntry {
  const hand = { id, bb: 100, sb: 50, startedAt: 0 } as HandHistory
  const reported = { id, at: 0, bb: 100, sb: 50, profit: net, ev: reportedEv } as ReportedHand
  return { id, at: 0, hero: { hand, net, rakePaid: 0 }, reported }
}

describe('profit graph, all-in EV view', () => {
  const timeline = [entry('a', 500, 200), entry('b', -100, -100), entry('c', -300, 100)]
  const last = (fig: ReturnType<typeof buildProfitFigure>, name: string) => {
    const trace = fig.traces.find(d => d.name === name) as { y: number[] } | undefined
    return trace?.y[trace.y.length - 1]
  }

  it("replaces all-in hands with their EV, and draws Pokerlulu's EV as a reference", () => {
    const allIn = new Map<string, AllInResult>([
      ['a', { ev: 210, equity: 0.6 }],
      ['c', { ev: 90, equity: 0.55 }],
    ])
    const fig = buildProfitFigure(timeline, 'bb', i18n.t, 'ev', allIn)
    expect(last(fig, 'Net won (rebuilt)')).toBe(1)
    // 2.1 + (−1, not an all-in) + 0.9
    expect(last(fig, 'All-in EV (rebuilt)')).toBe(2)
    expect(last(fig, "Pokerlulu's all-in EV")).toBe(2)
  })

  it('draws no EV line until the equity is worked out', () => {
    const fig = buildProfitFigure(timeline, 'bb', i18n.t, 'ev', null)
    expect(last(fig, 'All-in EV (rebuilt)')).toBeUndefined()
    expect(last(fig, 'Net won (rebuilt)')).toBe(1)
  })
})

describe('profit graph, rake view', () => {
  type Trace = { name: string; y: number[]; visible?: boolean | 'legendonly'; customdata: string[][] }
  const trace = (fig: ReturnType<typeof buildProfitFigure>, name: string) =>
    fig.traces.find(d => d.name === name) as unknown as Trace

  it("hides Pokerlulu's line while it would only repeat the rebuilt one", () => {
    const fig = buildProfitFigure([entry('a', 500, 500), entry('b', -100, -100)], 'bb', i18n.t)
    expect(trace(fig, 'Pokerlulu-reported').visible).toBe('legendonly')
    expect(fig.caption[1]).toContain('Click "Pokerlulu-reported" in the legend')
  })

  it('shows it while some hands Pokerlulu lists are not rebuilt yet', () => {
    const pending = { ...entry('c', 300, 300), hero: null }
    const fig = buildProfitFigure([entry('a', 500, 500), pending], 'bb', i18n.t)
    expect(trace(fig, 'Pokerlulu-reported').visible).toBe(true)
    expect(trace(fig, 'Pokerlulu-reported').y).toEqual([5, 8])
  })

  it('counts a chip axis in the unit the language writes big numbers in, with exact tooltips', () => {
    const big = (id: string, net: number) => {
      const e = entry(id, net, net)
      return { ...e, hero: { ...e.hero!, hand: { ...e.hero!.hand, sb: 25_000_000, bb: 50_000_000 } } }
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
