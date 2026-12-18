/**
 * Cumulative profit over hands, in four views on one x axis: the n-th hand you played.
 *
 * The rake view:
 *
 *   Net won (rebuilt)        from hand histories, rake and jackpot fee taken. The number this tool
 *                            stands behind. Jackpot payouts are not in it.
 *   Before rake (rebuilt)    the same hands with each pot's rake share given back. The gap between
 *                            these two is your rake bill, drawn where you can see it grow.
 *
 * The showdown view splits "Net won" into the hands you took to showdown and the rest — the blue
 * and red lines of cash-game trackers. The two add up to the green line, to the cent.
 *
 * The all-in EV view replaces each all-in's result with its expected value (see
 * `analysis/allIn.ts`).
 *
 * The by-street view splits the non-showdown line by the street each hand ended on (see
 * `analysis/nonShowdown.ts`): blinds, preflop, flop, turn and river, which add up to it. It also
 * returns, for its table, each part's hands and result split into the hero's folds and the pots
 * everyone else folded to the hero.
 *
 * The x axis is the hand count, not the date: a ring-game graph is about results per hand played,
 * and dates would squeeze a 2,000-hand evening into the same width as an idle week.
 *
 * In bb, every hand is converted at its own stake before it is added, so the line is not dominated
 * by the biggest stake. In chips, it is the plain running total of chips, drawn in the unit the
 * language writes large numbers in (억 in Korean, B in English) so the ticks stay short; the
 * tooltips give the exact count.
 *
 * One tooltip covers every line at the hovered hand (Plotly's "x unified" hover), so the gap
 * between two lines can be read off directly. That needs a point on every line at every hand:
 * the showdown and non-showdown lines carry the hands that are not theirs as flat steps, and say
 * nothing about such a hand in their row. (In bb, the showdown line and the by-street parts can
 * move by a cent on such a hand: they are rounded so that they add up exactly to the line they
 * split.) The hand's date and stakes, shared by all lines, head
 * the tooltip from an invisible trace on a hidden axis of its own, so that it neither stretches
 * the y axis nor counts as a line.
 */

import type { Data, Layout, ScatterData } from 'plotly.js'
import type { AllInResult } from '../analysis/allIn'
import { wentToShowdown } from '../analysis/breakdowns'
import type { HeroHand } from '../analysis/heroResults'
import type { EndPart } from '../analysis/nonShowdown'
import { END_PARTS, nonShowdownEnd } from '../analysis/nonShowdown'
import type { Translate, TranslationKey } from '../i18n'
import { CHROME, SERIES, STREET_ENDS } from './palette'
import { LEGEND_BELOW } from './plotConfig'

export type ProfitUnit = 'bb' | 'chips'
export type ProfitView = 'rake' | 'showdown' | 'ev' | 'streets'

/** Hands, and their summed result in the figure's unit. */
export interface Tally {
  hands: number
  amount: number
}

/** One part of the by-street view, for its table. */
export interface StreetRow {
  part: EndPart
  /** Everyone else folded and the hero took the pot (a walk, in the blinds row). */
  othersFolded: Tally
  /**
   * The hero folded, having put chips in. A fold with nothing in (not in the blinds) costs nothing
   * and is left out of the count, so the row reads as what each blind or bet given up cost.
   */
  heroFolded: Tally
}

export interface Figure {
  traces: Data[]
  layout: Partial<Layout>
  caption: string[]
  /** The by-street view's parts, in street order; absent in the other views. */
  streets?: StreetRow[]
}

interface Series {
  x: number[]
  y: number[]
  /**
   * For the tooltip: the raw amounts (this hand, running total), formatted later. This hand is
   * null where the hand is not in this line (a showdown hand, on the non-showdown line).
   */
  custom: Array<[number | null, number]>
  total: number
}

const emptySeries = (): Series => ({ x: [], y: [], custom: [], total: 0 })

function add(series: Series, x: number, amount: number, inLine = true): void {
  series.total += amount
  series.x.push(x)
  series.y.push(round(series.total))
  series.custom.push([inLine ? amount : null, series.total])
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
  heroes: readonly HeroHand[],
  unit: ProfitUnit,
  t: Translate,
  view: ProfitView = 'rake',
  /** All-in EV by hand id, for the EV view; null while it is still being worked out. */
  allIn: ReadonlyMap<string, AllInResult> | null = null,
  lang = 'en',
  /** A phone: each tooltip row wraps after the line's name, so the tooltip fits the chart. */
  narrow = false
): Figure {
  const net = emptySeries()
  const beforeRake = emptySeries()
  const showdown = emptySeries()
  const nonShowdown = emptySeries()
  const ev = emptySeries()
  const parts = new Map<EndPart, Series>(END_PARTS.map(p => [p, emptySeries()]))
  const rows = new Map<EndPart, StreetRow>(
    END_PARTS.map(part => [part, { part, othersFolded: { hands: 0, amount: 0 }, heroFolded: { hands: 0, amount: 0 } }])
  )
  /** For the tooltip's first row, by hand: when, and at what stakes. */
  const context: Array<[string, string]> = []

  // Stakes as the headline writes them (2500만/5000만, 25M/50M), dates in the page's language.
  const compact = new Intl.NumberFormat(lang, { notation: 'compact', maximumFractionDigits: 2 })
  const stakesOf = (sb: number, bb: number) => `${compact.format(sb)}/${compact.format(bb)}`
  heroes.forEach(({ hand, net: n, rakePaid }, i) => {
    const x = i + 1
    context.push([new Date(hand.startedAt).toLocaleString(lang), stakesOf(hand.sb, hand.bb)])
    const scale = unit === 'bb' ? (hand.bb > 0 ? 1 / hand.bb : 0) : 1
    add(net, x, n * scale)
    if (view === 'rake') add(beforeRake, x, (n + rakePaid) * scale)
    else if (view === 'showdown') {
      // Both lines step at every hand, the one the hand is not in by zero.
      const atShowdown = wentToShowdown(hand)
      add(showdown, x, atShowdown ? n * scale : 0, atShowdown)
      add(nonShowdown, x, atShowdown ? 0 : n * scale, !atShowdown)
    } else if (view === 'streets') {
      // Every line steps at every hand, as in the showdown view: by zero where the hand is not in it.
      const end = nonShowdownEnd(hand)
      const amount = end ? n * scale : 0
      add(nonShowdown, x, amount, end !== null)
      for (const [part, series] of parts) add(series, x, end?.part === part ? amount : 0, end?.part === part)
      // A fold with nothing in moves no line; counted, it would only dilute its row.
      if (end && !(end.folded && n === 0)) {
        const tally = end.folded ? rows.get(end.part)!.heroFolded : rows.get(end.part)!.othersFolded
        tally.hands++
        tally.amount += amount
      }
    } else if (allIn) add(ev, x, (allIn.get(hand.id)?.ev ?? n) * scale)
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
  // Lines that split another add up to it to the cent. The non-showdown line keeps its own
  // rounding, so it is the same line in the showdown view and the by-street view.
  if (view === 'streets' && unit === 'bb') roundTogether([...parts.values()], nonShowdown)
  if (view === 'showdown' && unit === 'bb') takeTheRest(showdown, nonShowdown, net)
  // The axis counts in the unit of the lines it draws: net is not drawn in the by-street view.
  const all = view === 'streets' ? [nonShowdown, ...parts.values()] : [net, beforeRake, showdown, nonShowdown, ev]
  // A loop, not Math.max(...): one argument per point overflows the call stack past ~100k hands.
  let maxAbs = 0
  for (const series of all) for (const y of series.y) maxAbs = Math.max(maxAbs, Math.abs(y))
  const axisUnit = unit === 'chips' ? chipUnit(maxAbs, lang) : { scale: 1, suffix: '' }

  const scaled = (ys: number[]) => (axisUnit.scale === 1 ? ys : ys.map(v => v / axisUnit.scale))
  // One row of the shared tooltip: the running total, then what this hand added to it, if the
  // hand is in this line.
  const thisHand = t('chart.profit.thisHand')
  const hover = (name: string) =>
    `${name}:${narrow ? '<br>' : ' '}<b>%{customdata[1]} ${unitLabel}</b> %{customdata[0]}<extra></extra>`
  /**
   * `uid` names the line to Plotly, so a line hidden from the legend stays hidden, and only that
   * line, when the set of lines changes (the EV line arriving) or the unit does.
   */
  const line = (series: Series, uid: string, name: string, style: ScatterData['line']): Data => ({
    type: 'scatter',
    mode: 'lines',
    uid,
    name,
    x: series.x,
    y: scaled(series.y),
    customdata: series.custom.map(([hand, sum]) => [
      hand === null ? '' : `(${thisHand} ${amount.format(hand)})`,
      total.format(sum),
    ]),
    line: { width: 2, ...style },
    hovertemplate: hover(name),
  }) as Data

  const traces: Data[] = []
  if (net.x.length > 0) {
    // Draws nothing and stays out of the legend; first, so its row heads the tooltip. On its own
    // hidden axis (`yaxis2` below), since Plotly fits an axis to every trace on it, drawn or not:
    // on the main one it would keep room for the net line after the legend hides it.
    traces.push({
      type: 'scatter',
      mode: 'none',
      uid: 'context',
      yaxis: 'y2',
      x: net.x,
      y: scaled(net.y),
      customdata: context,
      hovertemplate: '%{customdata[0]} · %{customdata[1]}<extra></extra>',
      showlegend: false,
    } as Data)
  }
  if (view === 'rake') {
    if (net.x.length > 0) {
      traces.push(
        line(beforeRake, 'beforeRake', t('chart.profit.beforeRake'), { color: SERIES.beforeRake, width: 1.5, dash: 'dot' }),
        line(net, 'net', t('chart.profit.net'), { color: SERIES.net })
      )
    }
  } else if (view === 'showdown') {
    if (net.x.length > 0) {
      traces.push(
        line(showdown, 'showdown', t('chart.profit.showdown'), { color: SERIES.showdown }),
        line(nonShowdown, 'nonShowdown', t('chart.profit.nonShowdown'), { color: SERIES.nonShowdown }),
        line(net, 'net', t('chart.profit.net'), { color: SERIES.net })
      )
    }
  } else if (view === 'streets') {
    if (net.x.length > 0) {
      // The parts first and their sum last, as the showdown view puts its sum (net) last.
      END_PARTS.forEach((part, i) =>
        traces.push(line(parts.get(part)!, `end-${part}`, t(END_KEYS[part]), { color: STREET_ENDS[i] }))
      )
      traces.push(line(nonShowdown, 'nonShowdown', t('chart.profit.nonShowdown'), { color: SERIES.nonShowdown }))
    }
  } else {
    if (ev.x.length > 0) traces.push(line(ev, 'ev', t('chart.profit.allInEv'), { color: SERIES.allInEv, dash: 'dot' }))
    if (net.x.length > 0) traces.push(line(net, 'net', t('chart.profit.net'), { color: SERIES.net }))
  }
  /** The lines drawn, the context trace aside. */
  const lineCount = Math.max(0, traces.length - 1)

  // The tooltip's title. Plotly 3.1+, not in @types/plotly.js yet; spread into the axis below, so
  // the axis's other keys are still type-checked.
  const unifiedTitle = { unifiedhovertitle: { text: `${t('chart.profit.hand')} %{x:,}` } }

  const layout: Partial<Layout> = {
    paper_bgcolor: 'rgba(0,0,0,0)',
    // The panel's own colour rather than transparent: Plotly draws the hover guide over a stroke
    // of this colour, which comes out white when there is none.
    plot_bgcolor: CHROME.surface,
    font: { color: CHROME.text },
    margin: { l: 72, r: 16, t: 16, b: 48 },
    // Every line at the hovered hand in one tooltip, under a vertical guide.
    hovermode: 'x unified',
    hoverlabel: {
      bgcolor: CHROME.surface,
      bordercolor: CHROME.zero,
      font: { color: CHROME.text, ...(narrow ? { size: 11 } : {}) },
    },
    // Legend clicks (hiding a line) survive a switch between bb and chips; another view starts
    // afresh. Set, not left to Plotly, which would count the context trace as a second line.
    showlegend: lineCount > 1,
    legend: { ...LEGEND_BELOW, uirevision: view },
    // Room for its title under the tick labels, now that the legend shares the bottom edge.
    xaxis: {
      title: { text: t('chart.profit.xaxis') },
      gridcolor: CHROME.grid,
      zeroline: false,
      automargin: true,
      spikecolor: CHROME.text,
      spikethickness: 1,
      ...unifiedTitle,
    },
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
    // The context trace's: over the main one, never drawn, never zoomed.
    yaxis2: { overlaying: 'y', visible: false, fixedrange: true },
  }

  const caption =
    view === 'streets'
      ? [t('chart.profit.captionStreets'), t('chart.profit.captionStreetsRead')]
      : [t(view === 'rake' ? 'chart.profit.caption' : view === 'showdown' ? 'chart.profit.captionShowdown' : 'chart.profit.captionEv')]
  return view === 'streets' ? { traces, layout, caption, streets: [...rows.values()] } : { traces, layout, caption }
}

/** The name of each part of the by-street view. */
export const END_KEYS = {
  blinds: 'chart.profit.end.blinds',
  preflop: 'chart.profit.end.preflop',
  flop: 'chart.profit.end.flop',
  turn: 'chart.profit.end.turn',
  river: 'chart.profit.end.river',
} as const satisfies Record<EndPart, TranslationKey>

/**
 * To the cent, a half away from zero: the way `Intl.NumberFormat` rounds the tooltip's figures, so
 * a line and its tooltip agree (Math.round alone takes -0.125 to -0.12, the tooltip to -0.13).
 * Never -0, which the tooltip would write "-0.00".
 */
function round(v: number): number {
  return (Math.sign(v) * Math.round(Math.abs(v) * 100)) / 100 || 0
}

/**
 * Lines that split `whole` between them, rounded together: rounded one by one they could miss it
 * by a cent (three parts of -0.333 round to -0.33 each, -0.99 against -1.00); rounded together
 * they add up to it at every hand, in the lines and in the tooltip. Only bb need it: chips are
 * whole, exact already.
 */
function roundTogether(lines: readonly Series[], whole: Series): void {
  whole.y.forEach((sum, i) => {
    const cents = roundToSum(lines.map(series => series.custom[i][1]), sum)
    lines.forEach((series, k) => {
      series.y[i] = cents[k]
      series.custom[i][1] = cents[k]
    })
    whole.custom[i][1] = sum
  })
}

/**
 * `rest` made the cents `whole` has over `other`, so the two add up to it at every hand, in the
 * lines and in the tooltip, while `other` keeps its own rounding. `rest` stays within a cent of
 * its own value: `whole` and `other` are each off by half a cent at most. Only bb need it.
 */
function takeTheRest(rest: Series, other: Series, whole: Series): void {
  whole.y.forEach((sum, i) => {
    const cents = Math.round(sum * 100) - Math.round(other.y[i] * 100)
    rest.y[i] = cents / 100 || 0
    rest.custom[i][1] = rest.y[i]
    other.custom[i][1] = other.y[i]
    whole.custom[i][1] = sum
  })
}

/**
 * `parts` rounded to cents so that they add up to `sum` (already rounded to cents): each part is
 * rounded down, then the cents still missing go to the parts with the largest remainders (or, the
 * other way round, are taken from the smallest). Each part stays within a cent of its own value
 * as long as `sum` is within a cent of the parts' total, as their total rounded is; given a `sum`
 * further off, the parts make up the difference and leave that bound.
 */
export function roundToSum(parts: readonly number[], sum: number): number[] {
  const exact = parts.map(p => p * 100)
  // The nudge keeps a float like 0.29 * 100 = 28.999999999999996 from rounding down a cent.
  const cents = exact.map(c => Math.floor(c + 1e-7))
  const byRemainder = exact.map((_, i) => i).sort((a, b) => exact[b] - cents[b] - (exact[a] - cents[a]))
  let missing = Math.round(sum * 100) - cents.reduce((a, b) => a + b, 0)
  for (let k = 0; missing > 0 && k < byRemainder.length; k++, missing--) cents[byRemainder[k]]++
  for (let k = byRemainder.length - 1; missing < 0 && k >= 0; k--, missing++) cents[byRemainder[k]]--
  return cents.map(c => c / 100)
}
