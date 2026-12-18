import { describe, expect, it } from 'vitest'
import type { AllInResult } from '../analysis/allIn'
import { identityT } from '../test/i18n'
import { bandAllIns, buildAllInFigure, EQUITY_BINS, equityBin, outcomeOf } from './allInChart'

const r = (equity: number, shareWon: number): AllInResult => ({ ev: 0, equity, shareWon })

describe('equityBin', () => {
  it('puts each equity in its 5% band, 100% in the top one', () => {
    expect(EQUITY_BINS).toBe(20)
    expect(equityBin(0)).toBe(0)
    expect(equityBin(0.049)).toBe(0)
    expect(equityBin(0.05)).toBe(1)
    // 0.15 is held as 0.1499…: it still opens the 15% band.
    expect(equityBin(0.15)).toBe(3)
    expect(equityBin(0.3)).toBe(6)
    expect(equityBin(0.999)).toBe(19)
    expect(equityBin(1)).toBe(19)
  })
})

describe('outcomeOf', () => {
  it('calls 99% and up won, 1% and down lost, and the rest split', () => {
    expect(outcomeOf(1)).toBe('won')
    expect(outcomeOf(0.99)).toBe('won')
    expect(outcomeOf(0.98)).toBe('split')
    expect(outcomeOf(0.5)).toBe('split')
    expect(outcomeOf(0.02)).toBe('split')
    expect(outcomeOf(0.01)).toBe('lost')
    expect(outcomeOf(0)).toBe('lost')
  })
})

describe('bandAllIns', () => {
  it('counts each band by outcome and sums its equities and shares', () => {
    const bands = bandAllIns([r(0.82, 1), r(0.81, 0), r(0.84, 0.5), r(0.31, 1)])
    expect(bands.counts.won[16]).toBe(1)
    expect(bands.counts.lost[16]).toBe(1)
    expect(bands.counts.split[16]).toBe(1)
    expect(bands.counts.won[6]).toBe(1)
    expect(bands.equity[16]).toBeCloseTo(2.47)
    expect(bands.shareWon[16]).toBeCloseTo(1.5)
    expect(bands.counts.won.reduce((a, b) => a + b, 0)).toBe(2)
  })
})

describe('buildAllInFigure', () => {
  const t = identityT
  // Band 16 (80–85%): 2 won, 1 split, 1 lost. Band 6 (30–35%): 1 lost.
  const bands = bandAllIns([r(0.82, 1), r(0.83, 1), r(0.84, 0.5), r(0.81, 0), r(0.31, 0)])
  const figure = buildAllInFigure(bands, t, 'en')
  type Bar = { name: string; y: number[]; base: number[]; showlegend?: boolean; yaxis?: string }
  const bars = figure.traces as unknown as Bar[]
  const top = bars.filter(b => b.yaxis === undefined)
  const bottom = bars.filter(b => b.yaxis === 'y2')

  it('draws counts on top and shares below, one legend entry per outcome', () => {
    expect(top.map(b => b.name)).toEqual(['chart.allIn.won', 'chart.allIn.split', 'chart.allIn.lost'])
    expect(bottom).toHaveLength(3)
    expect(bottom.every(b => b.showlegend === false)).toBe(true)
    expect(top.every(b => b.y.length === EQUITY_BINS)).toBe(true)
  })

  it('centres the counts on the split ones', () => {
    const [won, split, lost] = top
    expect(split.base[16]).toBe(-0.5)
    expect(won.base[16]).toBe(0.5)
    expect(won.y[16]).toBe(2)
    expect(lost.base[16]).toBe(-1.5)
    // No split: won starts at the middle line, lost hangs from it.
    expect(won.base[6]).toBe(0)
    expect(lost.base[6]).toBe(-1)
  })

  it('stacks lost, split and won to the whole of each band below', () => {
    const [won, split, lost] = bottom
    expect(lost.base[16]).toBe(0)
    expect(lost.y[16]).toBe(0.25)
    expect(split.base[16]).toBe(0.25)
    expect(won.base[16]).toBe(0.5)
    expect(won.base[16] + won.y[16]).toBe(1)
    // An empty band draws nothing.
    expect(won.y[0] + split.y[0] + lost.y[0]).toBe(0)
  })

  it('marks where the won part should start: the diagonal from 100% down to 0%', () => {
    const [line] = figure.layout.shapes!
    expect(line).toMatchObject({ xref: 'x2', yref: 'y2', x0: 0, y0: 1, x1: 1, y1: 0 })
    expect(figure.caption).toHaveLength(4)
  })
})
