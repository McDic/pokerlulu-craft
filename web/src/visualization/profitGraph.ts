/**
 * Cumulative profit over hands, in two views on one x axis: the n-th hand you played, out of
 * every hand known.
 *
 * The rake view:
 *
 *   Net won (rebuilt)        from hand histories, rake taken. The number this tool stands behind.
 *   Before rake (rebuilt)    the same hands with each pot's rake share given back. The gap between
 *                            these two is your rake bill, drawn where you can see it grow.
 *   Pokerlulu-reported       Pokerlulu's own per-hand profit, for every hand it listed. A reference:
 *                            it runs ahead of the rebuilt lines while logs are still downloading,
 *                            and should lie on top of "Net won" wherever both exist. So it starts
 *                            hidden (a legend click shows it) once every listed hand is rebuilt.
 *
 * The showdown view splits "Net won" into the hands you took to showdown and the rest — the blue
 * and red lines of cash-game trackers. The two add up to the green line.
 *
 * The all-in EV view replaces each all-in's result with its expected value (see
 * `analysis/allIn.ts`), beside Pokerlulu's own all-in EV as a reference.
 *
 * The x axis is the hand count, not the date: a ring-game graph is about results per hand played,
 * and dates would squeeze a 2,000-hand evening into the same width as an idle week.
 *
 * In bb, every hand is converted at its own stake before it is added, so the line is not dominated
 * by the biggest stake. In chips, it is the plain running total of chips, drawn in the unit the
 * language writes large numbers in (억 in Korean, B in English) so the ticks stay short; the
 * tooltips give the exact count.
 */

import type { Data, Layout, ScatterData } from 'plotly.js'
import type { AllInResult } from '../analysis/allIn'
import { wentToShowdown } from '../analysis/breakdowns'
import type { TimelineEntry } from '../analysis/heroResults'
import type { Translate } from '../i18n'
import { CHROME, SERIES } from './palette'
import { LEGEND_BELOW } from './plotConfig'

export type ProfitUnit = 'bb' | 'chips'
export type ProfitView = 'rake' | 'showdown' | 'ev'

export interface Figure {
  traces: Data[]
  layout: Partial<Layout>
  caption: string[]
}

interface Series {
  x: number[]
  y: number[]
  /** For the tooltip: when, stakes, and the raw amounts (this hand, running total) to format. */
  custom: Array<[string, string, number, number]>
  total: number
}

const emptySeries = (): Series => ({ x: [], y: [], custom: [], total: 0 })

function add(series: Series, x: number, amount: number, when: string, stakes: string): void {
  series.total += amount
  series.x.push(x)
  series.y.push(round(series.total))
  series.custom.push([when, stakes, amount, series.total])
}

/**
 * The unit an axis of chips counts in: the one `lang` writes `maxAbs` in when it writes numbers
 * short (억 for 1,500억 in Korean, B for 150B in English), and what one of it is worth.
 * Below the first such unit, plain chips.
 */
export function chipUnit(maxAbs: number, lang: string): { scale: number; suffix: string } {
  const compact = new Intl.NumberFormat(lang, { notation: 'compact' })
  const suffixOf = (v: number) =>
    compact
      .formatToParts(v)
      .filter(p => p.type === 'compact' || p.type === 'literal')
      .map(p => p.value)
      .join('')
  const suffix = suffixOf(maxAbs)
  if (suffix.trim() === '') return { scale: 1, suffix: '' }
  // The smallest power of ten written with that suffix is what one unit of it is worth.
  for (let e = 1; e <= 18; e++) if (suffixOf(10 ** e) === suffix) return { scale: 10 ** e, suffix }
  return { scale: 1, suffix: '' }
}

export function buildProfitFigure(
  timeline: readonly TimelineEntry[],
  unit: ProfitUnit,
  t: Translate,
  view: ProfitView = 'rake',
  /** All-in EV by hand id, for the EV view; null while it is still being worked out. */
  allIn: ReadonlyMap<string, AllInResult> | null = null,
  lang = 'en'
): Figure {
  const net = emptySeries()
  const beforeRake = emptySeries()
  const reported = emptySeries()
  const showdown = emptySeries()
  const nonShowdown = emptySeries()
  const ev = emptySeries()
  const reportedEv = emptySeries()

  // Whether Pokerlulu lists hands that are not rebuilt (logs still downloading): only then does
  // its line show something the rebuilt one does not.
  let unrebuilt = 0
  // Stakes as the headline writes them (2500만/5000만, 25M/50M), dates in the page's language.
  const compact = new Intl.NumberFormat(lang, { notation: 'compact', maximumFractionDigits: 2 })
  const stakesOf = (sb: number, bb: number) => `${compact.format(sb)}/${compact.format(bb)}`
  timeline.forEach((entry, i) => {
    const x = i + 1
    if (entry.reported && !entry.hero) unrebuilt++
    const when = new Date(entry.at).toLocaleString(lang)
    if (entry.hero) {
      const { hand, net: n, rakePaid } = entry.hero
      const scale = unit === 'bb' ? (hand.bb > 0 ? 1 / hand.bb : 0) : 1
      const stakes = stakesOf(hand.sb, hand.bb)
      add(net, x, n * scale, when, stakes)
      if (view === 'rake') add(beforeRake, x, (n + rakePaid) * scale, when, stakes)
      else if (view === 'showdown') add(wentToShowdown(hand) ? showdown : nonShowdown, x, n * scale, when, stakes)
      else if (allIn) add(ev, x, (allIn.get(hand.id)?.ev ?? n) * scale, when, stakes)
    }
    if (entry.reported && view !== 'showdown') {
      const r = entry.reported
      const scale = unit === 'bb' ? 1 / r.bb : 1
      if (view === 'rake') add(reported, x, r.profit * scale, when, stakesOf(r.sb, r.bb))
      else add(reportedEv, x, (r.ev ?? r.profit) * scale, when, stakesOf(r.sb, r.bb))
    }
  })

  const unitLabel = unit === 'bb' ? t('unit.bb') : t('unit.chips')
  // Chips are whole; bb carry two decimals. Formatted here, so the tooltip shows exact chips even
  // while the axis counts them in 억 or B.
  const digits = unit === 'bb' ? 2 : 0
  const amount = new Intl.NumberFormat(lang, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
    signDisplay: 'exceptZero',
  })
  const total = new Intl.NumberFormat(lang, { minimumFractionDigits: digits, maximumFractionDigits: digits })
  const all = [net, beforeRake, reported, showdown, nonShowdown, ev, reportedEv]
  const maxAbs = Math.max(0, ...all.flatMap(s => s.y.map(Math.abs)))
  const axisUnit = unit === 'chips' ? chipUnit(maxAbs, lang) : { scale: 1, suffix: '' }

  const hover = (name: string) =>
    `<b>${name}</b> · ${t('chart.profit.hand')} %{x:,}<br>%{customdata[0]} · %{customdata[1]}<br>` +
    `${t('chart.profit.thisHand')}: %{customdata[2]} ${unitLabel}<br>` +
    `${t('chart.profit.total')}: %{customdata[3]} ${unitLabel}<extra></extra>`
  const line = (series: Series, name: string, style: ScatterData['line'], extra: Partial<ScatterData> = {}): Data => ({
    type: 'scatter',
    mode: 'lines',
    name,
    x: series.x,
    y: axisUnit.scale === 1 ? series.y : series.y.map(v => v / axisUnit.scale),
    customdata: series.custom.map(([when, stakes, hand, sum]) => [when, stakes, amount.format(hand), total.format(sum)]),
    line: { width: 2, ...style },
    hovertemplate: hover(name),
    ...extra,
  }) as Data

  const traces: Data[] = []
  if (view === 'rake') {
    if (reported.x.length > 0) {
      // Once every listed hand is rebuilt, this line lies exactly on the solid one: off until asked for.
      traces.push(
        line(reported, t('chart.profit.reported'), { color: SERIES.reported, width: 1.5, dash: 'dash' }, {
          uid: 'reported',
          visible: unrebuilt > 0 ? true : 'legendonly',
        })
      )
    }
    if (net.x.length > 0) {
      traces.push(
        line(beforeRake, t('chart.profit.beforeRake'), { color: SERIES.beforeRake, width: 1.5, dash: 'dot' }),
        line(net, t('chart.profit.net'), { color: SERIES.net })
      )
    }
  } else if (view === 'showdown') {
    if (net.x.length > 0) {
      traces.push(
        line(showdown, t('chart.profit.showdown'), { color: SERIES.showdown }),
        line(nonShowdown, t('chart.profit.nonShowdown'), { color: SERIES.nonShowdown }),
        line(net, t('chart.profit.net'), { color: SERIES.net })
      )
    }
  } else {
    if (reportedEv.x.length > 0) {
      traces.push(line(reportedEv, t('chart.profit.reportedEv'), { color: SERIES.reported, width: 1.5, dash: 'dash' }))
    }
    if (ev.x.length > 0) traces.push(line(ev, t('chart.profit.allInEv'), { color: SERIES.allInEv, dash: 'dot' }))
    if (net.x.length > 0) traces.push(line(net, t('chart.profit.net'), { color: SERIES.net }))
  }

  const layout: Partial<Layout> = {
    paper_bgcolor: 'rgba(0,0,0,0)',
    plot_bgcolor: 'rgba(0,0,0,0)',
    font: { color: CHROME.text },
    margin: { l: 72, r: 16, t: 16, b: 48 },
    hovermode: 'closest',
    // Legend clicks (showing the Pokerlulu line) survive a switch between bb and chips; another
    // view starts afresh.
    legend: { ...LEGEND_BELOW, uirevision: view },
    // Room for its title under the tick labels, now that the legend shares the bottom edge.
    xaxis: { title: { text: t('chart.profit.xaxis') }, gridcolor: CHROME.grid, zeroline: false, automargin: true },
    yaxis: {
      title: { text: unitLabel },
      gridcolor: CHROME.grid,
      zeroline: true,
      zerolinecolor: CHROME.zero,
      tickformat: ',',
      ticksuffix: axisUnit.suffix,
      // Room for the longest tick label, whatever the unit.
      automargin: true,
    },
  }

  const caption =
    view === 'rake'
      ? [
          t('chart.profit.caption'),
          ...(reported.x.length > 0
            ? [t(unrebuilt > 0 ? 'chart.profit.captionReported' : 'chart.profit.captionReportedHidden')]
            : []),
        ]
      : view === 'showdown'
        ? [t('chart.profit.captionShowdown')]
        : [t('chart.profit.captionEv'), ...(reportedEv.x.length > 0 ? [t('chart.profit.captionEvReported')] : [])]
  return { traces, layout, caption }
}

function round(v: number): number {
  return Math.round(v * 100) / 100
}
