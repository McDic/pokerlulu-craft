/**
 * All-in equity: what the cards promised when the money went in, against what happened. A port
 * of Pokercraft Local's all-in equity chart.
 *
 * Every all-in the hero was in and that was run out with every hand shown goes into one of 20
 * bands of the hero's equity at the moment the money went in (0–5%, 5–10%, …). Two panels share
 * the equity axis:
 *
 *   top     how many all-ins fell in each band: won above the middle, split across it, lost below.
 *   bottom  the same all-ins as shares of their band: lost at the bottom, split, won on top. The
 *           dashed diagonal is the equity: lost plus half of split should reach it (at 30%
 *           equity, 70% of the band). Without splits that is where won starts. With them it is
 *           the split segment's middle: a hand run twice at equity e is won twice about e² of the
 *           time, split 2e(1 − e) and lost (1 − e)², and (1 − e)² + e(1 − e) = 1 − e. Running it
 *           twice is common on Pokerlulu, so the caption says so.
 *
 * Twenty bands, not ten: ten were too coarse to show where results run ahead of the cards when the
 * chart was built for Pokercraft Local.
 *
 * Equity and outcome are both measured on the pots the hero could win (see `analysis/allIn.ts`):
 * won takes at least 99% of them, after rake; lost, 1% or less; split, anything between (a chop, a
 * hand run twice and won once, a main pot and a side pot that went different ways).
 *
 * The section also gives Pokercraft Local's luck score (`equity/luck.ts`).
 */

import type { Data, Layout } from 'plotly.js'
import type { AllInResult } from '../analysis/allIn'
import type { Translate } from '../i18n'
import type { Figure } from './profitGraph'
import { CHROME, OUTCOME } from './palette'
import { LEGEND_BELOW } from './plotConfig'

export const EQUITY_BINS = 20

export type Outcome = 'won' | 'split' | 'lost'
/** Legend order: the good end first. */
export const OUTCOMES: readonly Outcome[] = ['won', 'split', 'lost']

/** How an all-in ended, from the share of the pots the hero could win that the hero took. */
export function outcomeOf(shareWon: number): Outcome {
  if (shareWon >= 0.99) return 'won'
  if (shareWon <= 0.01) return 'lost'
  return 'split'
}

/**
 * The band an equity falls in: [i/20, (i+1)/20), with 100% in the top band. The small nudge keeps
 * an equity that sits on an edge (15%, which floating point holds as 0.1499…) in the band it
 * opens.
 */
export function equityBin(equity: number, bins = EQUITY_BINS): number {
  return Math.min(bins - 1, Math.max(0, Math.floor(equity * bins + 1e-9)))
}

/** The all-ins by equity band: how many ended each way, and the band's sums for the table. */
export interface EquityBands {
  counts: Record<Outcome, number[]>
  /** Sum of the equities in each band. */
  equity: number[]
  /** Sum of the shares won in each band. */
  shareWon: number[]
}

export function bandAllIns(results: Iterable<AllInResult>, bins = EQUITY_BINS): EquityBands {
  const zeros = () => new Array<number>(bins).fill(0)
  const bands: EquityBands = { counts: { won: zeros(), split: zeros(), lost: zeros() }, equity: zeros(), shareWon: zeros() }
  for (const r of results) {
    const i = equityBin(r.equity, bins)
    bands.counts[outcomeOf(r.shareWon)][i]++
    bands.equity[i] += r.equity
    bands.shareWon[i] += r.shareWon
  }
  return bands
}

/** A band's label, "15% – 20%". */
export function bandLabel(i: number, lang: string, bins = EQUITY_BINS): string {
  const pct = new Intl.NumberFormat(lang, { style: 'percent', maximumFractionDigits: 0 })
  return `${pct.format(i / bins)} – ${pct.format((i + 1) / bins)}`
}

/** The name of each outcome, in the legend, the tooltips and the table. */
export const OUTCOME_KEYS = {
  won: 'chart.allIn.won',
  split: 'chart.allIn.split',
  lost: 'chart.allIn.lost',
} as const

export function buildAllInFigure(bands: EquityBands, t: Translate, lang: string, narrow = false): Figure {
  const { counts } = bands
  const bins = counts.won.length
  const width = 1 / bins
  const ratePct = new Intl.NumberFormat(lang, { style: 'percent', maximumFractionDigits: 1 })
  const int = new Intl.NumberFormat(lang)
  const x = Array.from({ length: bins }, (_, i) => (i + 0.5) * width)
  const band = Array.from({ length: bins }, (_, i) => bandLabel(i, lang, bins))
  const totals = x.map((_, i) => counts.won[i] + counts.split[i] + counts.lost[i])
  const rate = (o: Outcome) => counts[o].map((n, i) => (totals[i] > 0 ? n / totals[i] : 0))

  // Top panel: counts, centred on the split ones, won above and lost below.
  const countBase: Record<Outcome, number[]> = {
    won: counts.split.map(s => s / 2),
    split: counts.split.map(s => -s / 2),
    lost: counts.split.map((s, i) => -(s / 2 + counts.lost[i])),
  }
  // Bottom panel: shares of the band, lost from the bottom, then split, then won up to 100%.
  const rates = { won: rate('won'), split: rate('split'), lost: rate('lost') }
  const rateBase: Record<Outcome, number[]> = {
    lost: rates.lost.map(() => 0),
    split: rates.lost,
    won: rates.lost.map((l, i) => l + rates.split[i]),
  }

  // A 2px surface-coloured gap parts neighbouring bands and the segments stacked in one: with the
  // split segment's place between the other two, the cue that does not depend on colour.
  const marker = (o: Outcome) => ({ color: OUTCOME[o], line: { color: CHROME.surface, width: 2 } })
  const traces: Data[] = []
  for (const o of OUTCOMES) {
    const name = t(OUTCOME_KEYS[o])
    traces.push({
      type: 'bar',
      name,
      legendgroup: o,
      x,
      y: counts[o],
      base: countBase[o],
      width,
      marker: marker(o),
      customdata: band.map((b, i) => [b, int.format(counts[o][i]), int.format(totals[i])]),
      hovertemplate: t('chart.allIn.hover.count', { outcome: name }),
    } as Data)
  }
  for (const o of OUTCOMES) {
    const name = t(OUTCOME_KEYS[o])
    traces.push({
      type: 'bar',
      name,
      legendgroup: o,
      showlegend: false,
      xaxis: 'x2',
      yaxis: 'y2',
      x,
      y: rates[o],
      base: rateBase[o],
      width,
      marker: marker(o),
      customdata: band.map((b, i) => [b, ratePct.format(rates[o][i]), int.format(totals[i])]),
      hovertemplate: t('chart.allIn.hover.rate', { outcome: name }),
    } as Data)
  }

  const equityAxis = {
    range: [0, 1] as [number, number],
    tickformat: '.0%',
    // Every 10%, or every 20% where eleven labels would have to stand on end.
    dtick: narrow ? 0.2 : 0.1,
    fixedrange: true,
    gridcolor: CHROME.grid,
    zeroline: false,
  }
  const layout: Partial<Layout> = {
    paper_bgcolor: 'rgba(0,0,0,0)',
    plot_bgcolor: 'rgba(0,0,0,0)',
    font: { color: CHROME.text },
    margin: { l: 64, r: 16, t: 16, b: 48 },
    barmode: 'overlay',
    hoverlabel: {
      bgcolor: CHROME.surface,
      bordercolor: CHROME.zero,
      font: { color: CHROME.text, ...(narrow ? { size: 11 } : {}) },
    },
    showlegend: true,
    legend: LEGEND_BELOW,
    xaxis: { ...equityAxis, anchor: 'y', matches: 'x2', automargin: true },
    yaxis: {
      domain: [0.56, 1],
      anchor: 'x',
      title: { text: t('chart.allIn.axis.count') },
      fixedrange: true,
      // Counts run both ways from the middle, so a negative tick would mean nothing.
      showticklabels: false,
      gridcolor: CHROME.grid,
      zeroline: true,
      zerolinecolor: CHROME.zero,
    },
    xaxis2: { ...equityAxis, anchor: 'y2', title: { text: t('chart.allIn.axis.equity') }, automargin: true },
    yaxis2: {
      domain: [0, 0.4],
      anchor: 'x2',
      title: { text: t('chart.allIn.axis.rate') },
      range: [0, 1],
      tickformat: '.0%',
      fixedrange: true,
      gridcolor: CHROME.grid,
      zeroline: false,
    },
    shapes: [
      {
        type: 'line',
        xref: 'x2',
        yref: 'y2',
        x0: 0,
        y0: 1,
        x1: 1,
        y1: 0,
        line: { color: CHROME.reference, width: 2, dash: 'dash' },
      },
    ],
  }

  return { traces, layout, caption: allInCaption(t) }
}

/** How to read the chart, one paragraph per line; shown before the figure is ready, too. */
export function allInCaption(t: Translate): string[] {
  return [t('chart.allIn.caption'), t('chart.allIn.captionPanels'), t('chart.allIn.captionOutcome'), t('chart.allIn.captionLuck')]
}
