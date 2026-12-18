/**
 * The 13×13 starting-hand grid as a heatmap: one cell per starting hand, coloured by how often
 * the hero played it (VPIP), raised it (PFR) or opened it when folded to (RFI).
 *
 * Frequency only. A cell holds a few dozen hands at most, which pins down a rate but not a win
 * rate (see startingHands.ts); profit goes by hand class in the results breakdown.
 *
 * The grids are drawn side by side, one per position, on one fixed 0–100% scale, so a colour means
 * the same rate in every grid. The scale is drawn once beside them (Preflop.tsx), not on each.
 */

import type { Data, Layout } from 'plotly.js'
import type { PreflopCounts } from '../analysis/preflop'
import { rate } from '../analysis/preflop'
import { cellLabel } from '../analysis/startingHands'
import type { Translate, TranslationKey } from '../i18n'
import { CHROME, SEQUENTIAL } from './palette'

export type GridMeasure = 'vpip' | 'pfr' | 'rfi'
export const GRID_MEASURES: readonly GridMeasure[] = ['vpip', 'pfr', 'rfi']

export const GRID_MEASURE_KEYS: Record<GridMeasure, TranslationKey> = {
  vpip: 'preflop.stat.vpip',
  pfr: 'preflop.stat.pfr',
  rfi: 'preflop.stat.rfi',
}

/** How many times the hero did it, and how many times they could have. */
export function cellCount(counts: PreflopCounts, measure: GridMeasure): { done: number; chances: number } {
  switch (measure) {
    case 'vpip':
      return { done: counts.vpip, chances: counts.hands }
    case 'pfr':
      return { done: counts.pfr, chances: counts.hands }
    case 'rfi':
      return { done: counts.rfi, chances: counts.rfiChances }
  }
}

/** The tooltip's (and a grid's summary's) "done of chances" line for the measure. */
export function chancesKey(measure: GridMeasure): TranslationKey {
  return measure === 'rfi' ? 'preflop.grid.hoverRfi' : 'preflop.grid.hoverHands'
}

export interface GridFigure {
  traces: Data[]
  layout: Partial<Layout>
  /** Rates by cell, null where there was no chance; the table view reads the same numbers. */
  rates: (number | null)[][]
}

export function buildRangeFigure(
  grid: readonly (readonly PreflopCounts[])[],
  measure: GridMeasure,
  t: Translate,
  lang: string
): GridFigure {
  const int = new Intl.NumberFormat(lang)
  const rates = grid.map(row => row.map(c => {
    const { done, chances } = cellCount(c, measure)
    return rate(done, chances)
  }))
  const labels = grid.map((row, i) => row.map((_, j) => cellLabel(i, j)))
  const custom = grid.map(row => row.map(c => {
    const { done, chances } = cellCount(c, measure)
    return [int.format(done), int.format(chances)]
  }))
  const name = t(GRID_MEASURE_KEYS[measure])

  const traces: Data[] = [
    {
      type: 'heatmap',
      z: rates,
      text: labels as unknown as string[],
      customdata: custom as unknown as string[],
      // Text sized to the cells (Plotly's automatic size), coloured for contrast with each one.
      texttemplate: '%{text}',
      zmin: 0,
      zmax: 1,
      colorscale: SEQUENTIAL as [number, string][],
      // The surface shows between cells, and in cells never dealt.
      xgap: 2,
      ygap: 2,
      hoverongaps: false,
      showscale: false,
      hovertemplate:
        `<b>%{text}</b><br>${name}: <b>%{z:.0%}</b><br>` +
        `${t(chancesKey(measure), { done: '%{customdata[0]}', chances: '%{customdata[1]}' })}<extra></extra>`,
    } as Data,
  ]

  const axis = {
    showticklabels: false,
    showgrid: false,
    zeroline: false,
    fixedrange: true,
    ticks: '' as const,
  }
  const layout: Partial<Layout> = {
    paper_bgcolor: 'rgba(0,0,0,0)',
    plot_bgcolor: 'rgba(0,0,0,0)',
    font: { color: CHROME.text },
    margin: { l: 2, r: 2, t: 2, b: 2 },
    xaxis: { ...axis, constrain: 'domain' },
    // Row 0 (aces) at the top, and square cells.
    yaxis: { ...axis, autorange: 'reversed', scaleanchor: 'x', constrain: 'domain' },
  }
  return { traces, layout, rates }
}
