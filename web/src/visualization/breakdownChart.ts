/**
 * Results by position, stake, pot size, day, hour or hand class, as grouped bars.
 *
 * Two bars per group, on one axis because they share a unit: what the hero won after rake (with
 * its 95% confidence interval) and the rake the hero paid. The two add up to the result before
 * rake, which the table beneath the chart lists.
 */

import type { Data, Layout } from 'plotly.js'
import type { Dimension, Group, Measure } from '../analysis/breakdowns'
import { interval95, measured, NO_FLOP, POT_EDGES } from '../analysis/breakdowns'
import type { FlopPosition, PotType } from '../analysis/postflop'
import type { HandClass } from '../analysis/startingHands'
import type { Translate } from '../i18n'
import { CHROME, SERIES } from './palette'
import { LEGEND_BELOW } from './plotConfig'

export interface Figure {
  traces: Data[]
  layout: Partial<Layout>
  /** Some small group's interval runs past the axis (the table lists it in full). */
  clipped: boolean
}

/**
 * Groups with fewer hands than this do not stretch the axis with their intervals: a stake played
 * for 22 hands has an interval ten times wider than everything else, and would flatten the rest.
 */
export const MIN_HANDS_FOR_SCALE = 200

/** A short label for a group, in the reader's language. */
export function groupLabel(dimension: Dimension, key: string, t: Translate, lang: string): string {
  switch (dimension) {
    case 'position':
      return key === '?' ? t('breakdown.unknown') : key
    case 'stake': {
      const compact = new Intl.NumberFormat(lang, { notation: 'compact', maximumFractionDigits: 1 })
      return key
        .split('/')
        .map(n => compact.format(Number(n)))
        .join('/')
    }
    case 'potSize': {
      const i = Number(key)
      if (i === 0) return t('breakdown.pot.under', { hi: POT_EDGES[0] })
      if (i >= POT_EDGES.length) return t('breakdown.pot.over', { lo: POT_EDGES[POT_EDGES.length - 1] })
      return t('breakdown.pot.range', { lo: POT_EDGES[i - 1], hi: POT_EDGES[i] })
    }
    case 'day':
      return key
    case 'hour':
      return t('breakdown.hourLabel', { hour: key.padStart(2, '0') })
    case 'handClass':
      return key === '?' ? t('breakdown.unknown') : t(`handClass.${key as HandClass}`)
    case 'potType':
      return key === NO_FLOP ? t('breakdown.noFlop') : t(`postflop.potType.${key as PotType}`)
    case 'flopPosition':
      return key === NO_FLOP ? t('breakdown.noFlop') : t(`postflop.flopPosition.${key as FlopPosition}`)
  }
}

const round1 = (v: number | null) => (v === null ? null : Math.round(v * 10) / 10)

export function buildBreakdownFigure(
  groups: readonly Group[],
  dimension: Dimension,
  measure: Measure,
  t: Translate,
  lang: string
): Figure {
  const x = groups.map(g => groupLabel(dimension, g.key, t, lang))
  const won = groups.map(g => round1(measured(g, measure)))
  const rake = groups.map(g => round1(measured(g, measure, true)))
  const ci = groups.map(g => interval95(g, measure))
  const unit = measure === 'bb100' ? t('breakdown.unit.bb100') : t('unit.bb')
  const signed = new Intl.NumberFormat(lang, { maximumFractionDigits: 1, signDisplay: 'exceptZero' })
  const int = new Intl.NumberFormat(lang)
  // [interval, hands] for the hover readout, formatted here: a group of one hand has no interval.
  const custom = groups.map((g, i) => {
    const half = ci[i]
    const mid = won[i]
    const interval = half === null || mid === null ? '—' : `${signed.format(mid - half)} … ${signed.format(mid + half)}`
    return [interval, int.format(g.hands)]
  })

  // The axis fits every bar, and the intervals of groups big enough to read.
  const values: number[] = [0]
  let clipped = false
  groups.forEach((g, i) => {
    const mid = won[i]
    if (mid === null) return
    values.push(mid, rake[i] ?? 0)
    const half = ci[i]
    if (half === null) return
    const small = g.hands < MIN_HANDS_FOR_SCALE && groups.some(o => o.hands >= MIN_HANDS_FOR_SCALE)
    if (small) clipped = true
    else values.push(mid - half, mid + half)
  })
  const lo = Math.min(...values)
  const hi = Math.max(...values)
  const pad = (hi - lo) * 0.06 || 1
  const range: [number, number] = [lo - pad, hi + pad]
  if (clipped) {
    // Only say so if one actually runs past the edge.
    clipped = groups.some((_, i) => {
      const mid = won[i]
      const half = ci[i]
      return mid !== null && half !== null && (mid - half < range[0] || mid + half > range[1])
    })
  }

  const traces: Data[] = [
    {
      type: 'bar',
      name: t('breakdown.series.won'),
      x,
      y: won,
      customdata: custom,
      marker: { color: SERIES.net },
      error_y: {
        type: 'data',
        array: ci.map(v => (v === null ? 0 : round1(v))),
        visible: true,
        color: CHROME.interval,
        thickness: 1.5,
        width: 4,
      },
      hovertemplate:
        `<b>%{x}</b><br>${t('breakdown.series.won')}: <b>%{y:+,.1f}</b> ${unit}<br>` +
        `${t('breakdown.interval')}: %{customdata[0]}<br>` +
        `${t('breakdown.hands', { hands: '%{customdata[1]}' })}<extra></extra>`,
    },
    {
      type: 'bar',
      name: t('breakdown.series.rake'),
      x,
      y: rake,
      customdata: custom,
      marker: { color: SERIES.rake },
      hovertemplate:
        `<b>%{x}</b><br>${t('breakdown.series.rake')}: <b>%{y:,.1f}</b> ${unit}<br>` +
        `${t('breakdown.hands', { hands: '%{customdata[1]}' })}<extra></extra>`,
    },
  ]

  const layout: Partial<Layout> = {
    paper_bgcolor: 'rgba(0,0,0,0)',
    plot_bgcolor: 'rgba(0,0,0,0)',
    font: { color: CHROME.text },
    margin: { l: 64, r: 16, t: 16, b: 64 },
    barmode: 'group',
    bargap: 0.35,
    bargroupgap: 0.12,
    // Rounded data-ends.
    barcornerradius: 4,
    hovermode: 'closest',
    legend: { ...LEGEND_BELOW },
    xaxis: { type: 'category', gridcolor: CHROME.grid, automargin: true },
    yaxis: {
      title: { text: unit },
      gridcolor: CHROME.grid,
      zeroline: true,
      zerolinecolor: CHROME.zero,
      tickformat: ',',
      automargin: true,
      range,
    },
  }
  return { traces, layout, clipped }
}
