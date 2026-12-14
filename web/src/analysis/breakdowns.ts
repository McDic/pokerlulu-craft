/**
 * The hero's results split by one property of the hand: position, stake, pot size, day, hour or
 * starting-hand class.
 *
 * Rebuilt hands only, like every other number this tool stands behind.
 *
 * ## Mixed stakes
 *
 * Every hand is converted to big blinds *at its own stake* before anything is added up. A win
 * rate is then the average of those per-hand results, so a hand at 100M/200M counts exactly as
 * much as one at 500k/1M. Adding raw chips first would let the biggest stake swamp everything
 * else, and say nothing about how well any one game is played.
 *
 * ## Error bars
 *
 * A win rate measured over a few hundred hands is mostly noise. Each group therefore carries the
 * spread of its per-hand results, and the charts draw a 95% confidence interval from it (normal
 * approximation, ±1.96 standard errors). An interval that crosses zero means the sample has not
 * yet shown whether that group wins or loses.
 */

import type { HandHistory, Position } from '../format/handHistory'
import { STREETS } from '../format/handHistory'
import type { HeroHand } from './heroResults'
import { HAND_CLASSES, handClass } from './startingHands'

export type Dimension = 'position' | 'stake' | 'potSize' | 'day' | 'hour' | 'handClass'
export const DIMENSIONS: readonly Dimension[] = ['position', 'stake', 'potSize', 'day', 'hour', 'handClass']

export type Measure = 'bb100' | 'totalBb'

/**
 * The measure each dimension opens in. Position, stake and hour ask "how well do I play there",
 * a rate. Pot size, day and hand class ask "where did my result come from", a total: per 100
 * hands, a few huge pots (or big pairs, which win far more per hand than anything else) would
 * dwarf every other bucket.
 */
export const DEFAULT_MEASURE: Record<Dimension, Measure> = {
  position: 'bb100',
  stake: 'bb100',
  potSize: 'totalBb',
  day: 'totalBb',
  hour: 'bb100',
  handClass: 'totalBb',
}

export interface Group {
  /** Stable identity: a position, `sb/bb`, a pot bucket index, a date, an hour. */
  key: string
  /** Zero for an hour or day without hands, kept so a time axis has no silent gaps. */
  hands: number
  /** Sum of the per-hand results, in big blinds, after rake. */
  netBb: number
  /** Sum of the hero's share of rake, in big blinds. */
  rakeBb: number
  /** Sample standard deviation of the per-hand results in big blinds; null under two hands. */
  sdBb: number | null
}

/** Pot-size buckets, in big blinds of the pot before rake. The last starts where rake is capped. */
export const POT_EDGES: readonly number[] = [5, 10, 20, 50, 100, 200, 500]

const POSITION_ORDER: readonly (Position | '?')[] = [
  'UTG', 'UTG+1', 'UTG+2', 'LJ', 'HJ', 'CO', 'BTN', 'SB', 'BB', '?',
]

/** The pot-size bucket (an index into the gaps around {@link POT_EDGES}) of a pot in bb. */
export function potBucket(potBb: number): number {
  let i = 0
  while (i < POT_EDGES.length && potBb >= POT_EDGES[i]) i++
  return i
}

/** The local calendar day, `YYYY-MM-DD`. */
function localDay(ms: number): string {
  const d = new Date(ms)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

function keyOf(dimension: Dimension, { hand }: HeroHand): string {
  switch (dimension) {
    case 'position':
      return hand.players.find(p => p.seat === hand.heroSeat)?.position ?? '?'
    case 'stake':
      return `${hand.sb}/${hand.bb}`
    case 'potSize':
      return String(potBucket(potBb(hand)))
    case 'day':
      return localDay(hand.startedAt)
    case 'hour':
      return String(new Date(hand.startedAt).getHours())
    case 'handClass':
      return handClass(hand.players.find(p => p.seat === hand.heroSeat)?.cards ?? null) ?? '?'
  }
}

function compareKeys(dimension: Dimension): (a: string, b: string) => number {
  switch (dimension) {
    case 'position':
      return (a, b) => POSITION_ORDER.indexOf(a as Position) - POSITION_ORDER.indexOf(b as Position)
    case 'stake': {
      const parts = (k: string) => k.split('/').map(Number)
      return (a, b) => parts(a)[1] - parts(b)[1] || parts(a)[0] - parts(b)[0]
    }
    case 'potSize':
    case 'hour':
      return (a, b) => Number(a) - Number(b)
    case 'day':
      return (a, b) => a.localeCompare(b)
    case 'handClass': {
      const index = (k: string) => {
        const i = HAND_CLASSES.indexOf(k as (typeof HAND_CLASSES)[number])
        return i < 0 ? HAND_CLASSES.length : i
      }
      return (a, b) => index(a) - index(b)
    }
  }
}

/** The pot before rake, in big blinds. */
export function potBb(hand: HandHistory): number {
  if (hand.bb <= 0) return 0
  return hand.results.reduce((s, r) => s + r.invested, 0) / hand.bb
}

export function breakdown(heroes: readonly HeroHand[], dimension: Dimension): Group[] {
  const acc = new Map<string, { hands: number; sum: number; sumSq: number; rake: number }>()
  for (const h of heroes) {
    if (h.hand.bb <= 0) continue
    const key = keyOf(dimension, h)
    const net = h.net / h.hand.bb
    const g = acc.get(key) ?? { hands: 0, sum: 0, sumSq: 0, rake: 0 }
    g.hands++
    g.sum += net
    g.sumSq += net * net
    g.rake += h.rakePaid / h.hand.bb
    acc.set(key, g)
  }
  // A time axis keeps its empty slots: hours without hands, days without play.
  const empty = { hands: 0, sum: 0, sumSq: 0, rake: 0 }
  if (dimension === 'hour' && acc.size > 0) {
    for (let hour = 0; hour < 24; hour++) if (!acc.has(String(hour))) acc.set(String(hour), empty)
  }
  if (dimension === 'day' && acc.size > 0) {
    const days = [...acc.keys()].sort()
    const [y, m, d] = days[0].split('-').map(Number)
    for (let date = new Date(y, m - 1, d); localDay(date.getTime()) < days[days.length - 1]; ) {
      date = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1)
      const key = localDay(date.getTime())
      if (!acc.has(key)) acc.set(key, empty)
    }
  }

  return [...acc.entries()]
    .sort(([a], [b]) => compareKeys(dimension)(a, b))
    .map(([key, g]) => ({
      key,
      hands: g.hands,
      netBb: g.sum,
      rakeBb: g.rake,
      sdBb: g.hands >= 2 ? Math.sqrt(Math.max(0, (g.sumSq - (g.sum * g.sum) / g.hands) / (g.hands - 1))) : null,
    }))
}

/** The group's result in the given measure: bb per 100 hands, or total bb. Null without hands. */
export function measured(group: Group, measure: Measure, ofRake = false): number | null {
  if (group.hands === 0) return null
  const bb = ofRake ? group.rakeBb : group.netBb
  return measure === 'bb100' ? (bb / group.hands) * 100 : bb
}

/** Half the width of the result's 95% confidence interval, in the same measure; null if unknown. */
export function interval95(group: Group, measure: Measure): number | null {
  if (group.sdBb === null) return null
  const z = 1.96
  return measure === 'bb100' ? (z * group.sdBb * 100) / Math.sqrt(group.hands) : z * group.sdBb * Math.sqrt(group.hands)
}

/**
 * Whether the hero saw a showdown: still in at the end, with at least one opponent. All-ins
 * that were run out count; a hand that ended with everyone else folding, or with the hero
 * folding, does not.
 */
export function wentToShowdown(hand: HandHistory): boolean {
  if (hand.heroSeat === null) return false
  const folded = new Set<number>()
  for (const street of STREETS) for (const a of hand.streets[street]) if (a.kind === 'fold') folded.add(a.seat)
  if (folded.has(hand.heroSeat)) return false
  return hand.players.filter(p => !folded.has(p.seat)).length >= 2
}
