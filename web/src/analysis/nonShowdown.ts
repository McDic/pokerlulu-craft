/**
 * Where the non-showdown result comes from: every hand that ended without a showdown for the
 * hero, sorted by the street it ended on.
 *
 * ## The parts
 *
 * - **Blinds**: the hand ended before the flop and the hero never acted voluntarily in it. Blinds
 *   and entry posts given up, walks, and folds with nothing in (worth zero). "Voluntarily" is the
 *   VPIP rule of `preflop.ts`: a call, bet or raise. A blind or a poster who checks has not put
 *   money in voluntarily.
 * - **Preflop**: the hand ended before the flop after the hero called, bet or raised in it: an
 *   open folded to a 3-bet, a steal that took the blinds.
 * - **Flop, Turn, River**: the street the hand ended on. That is the street the hero folded on,
 *   or, when the hero won without a showdown, the street on which the last opponent folded.
 *
 * Splitting preflop in two keeps the blinds, a fixed cost of sitting at the table, from drowning
 * out what the hero's own preflop decisions did.
 *
 * ## What a part is not
 *
 * A hand counts in full in the part it ended in, chips from earlier streets included: a fold on
 * the river also gives up the flop and turn bets that went before it. A part is how hands ended,
 * not what that street's betting earned. Pots grow street by street, so a hand that ends later is
 * worth more either way; a street's wins and folds compare fairly with each other, one street
 * with another less so.
 */

import type { HandHistory, Street } from '../format/handHistory'
import { STREETS } from '../format/handHistory'
import { wentToShowdown } from './breakdowns'

export type EndPart = 'blinds' | 'preflop' | 'flop' | 'turn' | 'river'
/** In the order a hand reaches them. */
export const END_PARTS: readonly EndPart[] = ['blinds', 'preflop', 'flop', 'turn', 'river']

export interface NonShowdownEnd {
  part: EndPart
  /** The hero folded; otherwise everyone else did and the hero took the pot. */
  folded: boolean
}

/** Where a hand ended for the hero, or null if it went to showdown. */
export function nonShowdownEnd(hand: HandHistory): NonShowdownEnd | null {
  if (wentToShowdown(hand)) return null
  const hero = hand.heroSeat
  const heroFold = STREETS.find(s => hand.streets[s].some(a => a.seat === hero && a.kind === 'fold'))
  const street: Street = heroFold ?? lastFoldStreet(hand)
  if (street !== 'preflop') return { part: street, folded: heroFold !== undefined }
  const voluntary = hand.streets.preflop.some(
    a => a.seat === hero && (a.kind === 'call' || a.kind === 'bet' || a.kind === 'raise')
  )
  return { part: voluntary ? 'preflop' : 'blinds', folded: heroFold !== undefined }
}

/**
 * The street on which the last opponent folded, which ended a hand the hero won without a
 * showdown. Every such hand has a fold; the fallbacks only keep an odd hand from being lost.
 */
function lastFoldStreet(hand: HandHistory): Street {
  const reversed = [...STREETS].reverse()
  return (
    reversed.find(s => hand.streets[s].some(a => a.kind === 'fold')) ??
    reversed.find(s => hand.streets[s].length > 0) ??
    'preflop'
  )
}
