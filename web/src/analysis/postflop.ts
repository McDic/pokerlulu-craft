/**
 * The hands in which the hero saw a flop: what kind of pot it was, where the hero sat in it, and
 * how those hands ended.
 *
 * ## Which hands
 *
 * The hero **saw the flop** when they had not folded before it and the flop was dealt. A hand that
 * went all in before the flop and was run out counts: the hero was there when the flop came, as
 * every tracker counts it.
 *
 * ## How a flop is described
 *
 * - **Pot type**, from the number of bets and raises before the flop (posts and blinds are not
 *   actions): none is a limped pot, one a single-raised pot (SRP), two a 3-bet pot, three or more
 *   a 4-bet pot or bigger.
 * - **Flop position**. With exactly two players left, the hero is out of position when they act
 *   first on the flop and in position when the other player does. Three or more is multiway. A
 *   flop on which nobody acts at all (at most one player still had chips: an all-in before the
 *   flop) has no position to play, and is a group of its own.
 * - **Preflop role**: the hero made the last raise before the flop (the raiser), someone else did
 *   (the hero called it), or nobody raised (a limped pot).
 *
 * ## The statistics
 *
 * Each is a count over its chances, like the preflop ones:
 *
 * - **WTSD** (went to showdown): showdowns over flops seen. All-ins that were run out are
 *   showdowns.
 * - **W$SD** (won money at showdown): showdowns in which the hero collected chips, over
 *   showdowns. A split pot counts as won, as trackers count it.
 * - **WWSF** (won when saw flop): flops seen in which the hero collected chips, at showdown or
 *   not, over flops seen.
 *
 * "Collected chips" is the seat's `won`, after rake. A jackpot paid for the hand is not part of
 * it, the same as everywhere else in this tool.
 */

import type { HandHistory } from '../format/handHistory'
import { resultAt, wentToShowdown } from '../format/handHistory'

export type PotType = 'limped' | 'srp' | '3bp' | '4bp'
export const POT_TYPES: readonly PotType[] = ['limped', 'srp', '3bp', '4bp']

export type FlopPosition = 'ip' | 'oop' | 'multiway' | 'allIn'
export const FLOP_POSITIONS: readonly FlopPosition[] = ['ip', 'oop', 'multiway', 'allIn']

export type PreflopRole = 'raiser' | 'caller' | 'limped'
export const PREFLOP_ROLES: readonly PreflopRole[] = ['raiser', 'caller', 'limped']

/** How the hero's flop looked. */
export interface FlopSpot {
  potType: PotType
  flopPosition: FlopPosition
  role: PreflopRole
}

/** The hero's flop, or null when the hero did not see one. */
export function flopSpot(hand: HandHistory): FlopSpot | null {
  const preflop = hand.streets.preflop
  if (hand.board.length < 3) return null
  if (preflop.some(a => a.seat === hand.heroSeat && a.kind === 'fold')) return null
  if (!hand.players.some(p => p.seat === hand.heroSeat)) return null

  const raises = preflop.filter(a => a.kind === 'raise' || a.kind === 'bet')
  const potType: PotType = raises.length === 0 ? 'limped' : raises.length === 1 ? 'srp' : raises.length === 2 ? '3bp' : '4bp'
  const lastRaiser = raises.length > 0 ? raises[raises.length - 1].seat : null
  const role: PreflopRole = lastRaiser === null ? 'limped' : lastRaiser === hand.heroSeat ? 'raiser' : 'caller'

  const foldedBefore = new Set(preflop.filter(a => a.kind === 'fold').map(a => a.seat))
  const left = hand.players.filter(p => !foldedBefore.has(p.seat)).length
  const flop = hand.streets.flop
  let flopPosition: FlopPosition
  if (flop.length === 0) flopPosition = 'allIn'
  else if (left === 2) flopPosition = flop[0].seat === hand.heroSeat ? 'oop' : 'ip'
  else flopPosition = 'multiway'

  return { potType, flopPosition, role }
}

/** One flop the hero saw, and how it ended for them. */
export interface PostflopRecord {
  handId: string
  /** Players dealt in: the table size this hand was played at. */
  players: number
  spot: FlopSpot
  showdown: boolean
  /** Collected chips: at showdown, or because everyone else folded. */
  won: boolean
}

/** The hero's record for one hand; null if the hero did not see the flop. */
export function postflopRecord(hand: HandHistory): PostflopRecord | null {
  const spot = flopSpot(hand)
  if (!spot) return null
  return {
    handId: hand.id,
    players: hand.players.length,
    spot,
    showdown: wentToShowdown(hand),
    won: (resultAt(hand, hand.heroSeat)?.won ?? 0) > 0,
  }
}

export function postflopRecords(hands: readonly HandHistory[]): PostflopRecord[] {
  const out: PostflopRecord[] = []
  for (const hand of hands) {
    const record = postflopRecord(hand)
    if (record) out.push(record)
  }
  return out
}

export interface PostflopCounts {
  /** Flops seen: the chances of WTSD and WWSF. */
  flops: number
  /** Showdowns: WTSD, and the chances of W$SD. */
  showdowns: number
  /** Showdowns with chips collected: W$SD. */
  showdownsWon: number
  /** Flops seen with chips collected: WWSF. */
  flopsWon: number
}

export function countRecords(records: readonly PostflopRecord[]): PostflopCounts {
  const counts: PostflopCounts = { flops: 0, showdowns: 0, showdownsWon: 0, flopsWon: 0 }
  for (const r of records) {
    counts.flops++
    if (r.won) counts.flopsWon++
    if (r.showdown) {
      counts.showdowns++
      if (r.won) counts.showdownsWon++
    }
  }
  return counts
}

/** The ways a flop can be grouped, each with its groups in table order. */
export const POSTFLOP_GROUPINGS = {
  potType: POT_TYPES,
  flopPosition: FLOP_POSITIONS,
  role: PREFLOP_ROLES,
} as const
export type PostflopGrouping = keyof typeof POSTFLOP_GROUPINGS

/** Counts per group, in table order; groups without a single flop are left out. */
export function countBy<G extends PostflopGrouping>(
  records: readonly PostflopRecord[],
  grouping: G
): { group: (typeof POSTFLOP_GROUPINGS)[G][number]; counts: PostflopCounts }[] {
  const order = POSTFLOP_GROUPINGS[grouping] as readonly (typeof POSTFLOP_GROUPINGS)[G][number][]
  const groupOf = (r: PostflopRecord): string =>
    grouping === 'potType' ? r.spot.potType : grouping === 'flopPosition' ? r.spot.flopPosition : r.spot.role
  return order
    .map(group => ({ group, counts: countRecords(records.filter(r => groupOf(r) === group)) }))
    .filter(({ counts }) => counts.flops > 0)
}
