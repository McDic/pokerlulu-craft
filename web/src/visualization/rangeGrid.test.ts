import { describe, expect, it } from 'vitest'
import type { PreflopCounts } from '../analysis/preflop'
import { NO_COUNTS } from '../analysis/preflop'
import { identityT } from '../test/i18n'
import { buildRangeFigure } from './rangeGrid'

function grid(set: Record<string, Partial<PreflopCounts>>): PreflopCounts[][] {
  return Array.from({ length: 13 }, (_, i) =>
    Array.from({ length: 13 }, (_, j) => ({ ...NO_COUNTS, ...(set[`${i},${j}`] ?? {}) }))
  )
}

describe('buildRangeFigure', () => {
  const g = grid({ '0,0': { hands: 4, vpip: 4, pfr: 3, rfiChances: 2, rfi: 2 }, '12,7': { hands: 5 } })

  it('colours each cell by its rate, and leaves cells without a chance empty', () => {
    const vpip = buildRangeFigure(g, 'vpip', identityT, 'en')
    expect(vpip.rates[0][0]).toBe(1)
    expect(vpip.rates[12][7]).toBe(0)
    expect(vpip.rates[0][1]).toBeNull()
    expect(buildRangeFigure(g, 'pfr', identityT, 'en').rates[0][0]).toBe(0.75)
  })

  it('measures RFI against the times the hand was folded to the hero', () => {
    const rfi = buildRangeFigure(g, 'rfi', identityT, 'en')
    expect(rfi.rates[0][0]).toBe(1)
    expect(rfi.rates[12][7]).toBeNull()
  })

  it('leaves the colour scale to the page, which draws one for every grid', () => {
    const trace = buildRangeFigure(g, 'vpip', identityT, 'en').traces[0] as { showscale: boolean; zmin: number; zmax: number }
    // A fixed 0–100% range, so one colour means one rate in every grid.
    expect(trace).toMatchObject({ showscale: false, zmin: 0, zmax: 1 })
  })

  it('labels every cell with its hand', () => {
    const trace = buildRangeFigure(g, 'vpip', identityT, 'en').traces[0] as { text: string[][] }
    expect(trace.text[0][1]).toBe('AKs')
    expect(trace.text[1][0]).toBe('AKo')
  })
})
