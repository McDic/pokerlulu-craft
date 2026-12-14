/**
 * The hero's preflop decisions, hand by hand, and the usual tracker statistics built from them.
 *
 * ## The statistics
 *
 * Each is a count of times something was done over the times it *could* have been done, so every
 * one carries its own number of chances:
 *
 * - **VPIP** (voluntarily put money in pot): called or raised preflop. Chances: every hand in
 *   which the hero had a preflop decision. A walk (everyone folds to the big blind) gives the hero
 *   no decision and is left out, as trackers do; checking the big blind is not voluntary.
 * - **PFR** (preflop raise): raised preflop at any point. Same chances as VPIP.
 * - **RFI** (raise first in): raised when everyone before had folded. Chances: hands folded to
 *   the hero. In the cutoff, on the button and in the small blind this is the steal.
 * - **3-bet**: re-raised a single raise. Chances: the first time the hero faced exactly one raise
 *   and had not raised yet (after limping, too).
 * - **Fold to 3-bet**: folded after making the first raise and being re-raised once. Chances: the
 *   hero's next decision after their raise met exactly one re-raise.
 *
 * Blinds and posts are not decisions; a player who posted to be dealt in and then checks has not
 * put money in voluntarily either.
 *
 * Frequencies, unlike win rates, settle quickly (a rate's error shrinks with the square root of
 * the chances and is at most ±50% / √n), which is what lets the starting-hand grid show them cell
 * by cell.
 */

import type { Card, HandHistory, Position } from '../format/handHistory'
import { playerAt } from '../format/handHistory'
import type { GridCell } from './startingHands'
import { gridCell } from './startingHands'

export interface PreflopRecord {
  handId: string
  position: Position | null
  /** Players dealt in: the table size this hand was played at. */
  players: number
  cards: Card[] | null
  vpip: boolean
  pfr: boolean
  rfiChance: boolean
  rfi: boolean
  threeBetChance: boolean
  threeBet: boolean
  foldTo3BetChance: boolean
  foldTo3Bet: boolean
}

/** The hero's preflop record for one hand; null if the hero had no preflop decision. */
export function preflopRecord(hand: HandHistory): PreflopRecord | null {
  const hero = playerAt(hand, hand.heroSeat)
  if (!hero || hand.bombPot) return null
  const record: PreflopRecord = {
    handId: hand.id,
    position: hero.position,
    players: hand.players.length,
    cards: hero.cards,
    vpip: false,
    pfr: false,
    rfiChance: false,
    rfi: false,
    threeBetChance: false,
    threeBet: false,
    foldTo3BetChance: false,
    foldTo3Bet: false,
  }

  let decided = false
  /** Raises so far, the blinds not counted: 1 is an open, 2 a 3-bet. */
  let raises = 0
  /** Anyone has called or raised so far. */
  let entered = false
  let heroRaised = false
  /** The hero made the first raise. */
  let heroOpened = false

  for (const action of hand.streets.preflop) {
    const raise = action.kind === 'raise' || action.kind === 'bet'
    const voluntary = raise || action.kind === 'call'
    if (action.seat === hero.seat) {
      if (!decided && !entered) {
        record.rfiChance = true
        record.rfi = raise
      }
      decided = true
      if (!record.threeBetChance && raises === 1 && !heroRaised) {
        record.threeBetChance = true
        record.threeBet = raise
      }
      if (heroOpened && raises === 2 && !record.foldTo3BetChance) {
        record.foldTo3BetChance = true
        record.foldTo3Bet = action.kind === 'fold'
      }
      if (voluntary) record.vpip = true
      if (raise) {
        record.pfr = true
        if (raises === 0) heroOpened = true
        heroRaised = true
      }
    }
    if (raise) raises++
    if (voluntary) entered = true
  }
  return decided ? record : null
}

export function preflopRecords(hands: readonly HandHistory[]): PreflopRecord[] {
  const out: PreflopRecord[] = []
  for (const hand of hands) {
    const record = preflopRecord(hand)
    if (record) out.push(record)
  }
  return out
}

export interface PreflopCounts {
  hands: number
  vpip: number
  pfr: number
  rfiChances: number
  rfi: number
  threeBetChances: number
  threeBets: number
  foldTo3BetChances: number
  foldTo3Bets: number
}

export const NO_COUNTS: Readonly<PreflopCounts> = Object.freeze({
  hands: 0,
  vpip: 0,
  pfr: 0,
  rfiChances: 0,
  rfi: 0,
  threeBetChances: 0,
  threeBets: 0,
  foldTo3BetChances: 0,
  foldTo3Bets: 0,
})

export function addRecord(counts: PreflopCounts, r: PreflopRecord): void {
  counts.hands++
  if (r.vpip) counts.vpip++
  if (r.pfr) counts.pfr++
  if (r.rfiChance) counts.rfiChances++
  if (r.rfi) counts.rfi++
  if (r.threeBetChance) counts.threeBetChances++
  if (r.threeBet) counts.threeBets++
  if (r.foldTo3BetChance) counts.foldTo3BetChances++
  if (r.foldTo3Bet) counts.foldTo3Bets++
}

export function countRecords(records: readonly PreflopRecord[]): PreflopCounts {
  const counts = { ...NO_COUNTS }
  for (const r of records) addRecord(counts, r)
  return counts
}

/** Table order, early to late, then the blinds. */
export const POSITION_ORDER: readonly Position[] = ['UTG', 'UTG+1', 'UTG+2', 'LJ', 'HJ', 'CO', 'BTN', 'SB', 'BB']

/** Counts per position, in table order; positions never played are left out. */
export function countByPosition(records: readonly PreflopRecord[]): { position: Position; counts: PreflopCounts }[] {
  const byPosition = new Map<Position, PreflopCounts>()
  for (const r of records) {
    if (!r.position) continue
    const counts = byPosition.get(r.position) ?? { ...NO_COUNTS }
    addRecord(counts, r)
    byPosition.set(r.position, counts)
  }
  return POSITION_ORDER.filter(p => byPosition.has(p)).map(position => ({ position, counts: byPosition.get(position)! }))
}

/** Counts per starting hand, as a 13×13 grid (see startingHands.ts for the layout). */
export function countByCell(records: readonly PreflopRecord[]): PreflopCounts[][] {
  const grid = Array.from({ length: 13 }, () => Array.from({ length: 13 }, () => ({ ...NO_COUNTS })))
  for (const r of records) {
    const cell: GridCell | null = gridCell(r.cards)
    if (cell) addRecord(grid[cell.row][cell.col], r)
  }
  return grid
}

/** A rate, or null when there was no chance at all. */
export function rate(done: number, chances: number): number | null {
  return chances > 0 ? done / chances : null
}
