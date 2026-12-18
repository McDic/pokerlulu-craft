/**
 * All-in EV: what the hero's all-ins were worth, as opposed to how the cards fell.
 *
 * ## Which hands
 *
 * A hand counts when the money went in before the board was complete and the rest was dealt
 * with no more betting: the hero was still in, at least one opponent was too, and the board has
 * more cards than had been dealt at the last action. Every opponent's cards must have been shown
 * (on Pokerlulu they almost always are in that case); a hand where one was not is left as it was
 * played.
 *
 * ## The pots
 *
 * Players all in for different amounts make a main pot and side pots. They are rebuilt from what
 * every seat put in, folded seats' chips included: each distinct amount a live player put in
 * closes a pot, which every live player who put in at least that much is eligible for.
 *
 * ## The EV
 *
 * The equity engine gives the hero's expected share of each pot over every possible runout. The
 * hero's expected winnings are those shares of the pots, less rake and jackpot fee: the hand's
 * actual rake and fee are taken as a fraction of the whole pot. Both depend only on the pot's
 * size, which is settled once the money is in, so this is exact. EV = expected winnings − what the
 * hero put in. Running it twice changes the variance, not the EV, so a hand run twice counts once,
 * like any other (only its first board is known anyway, and only the cards dealt before the
 * all-in are used).
 *
 * ## Equity and the share actually won
 *
 * For charts that set what the cards promised against what happened, both are measured on the same
 * thing: the pots the hero contested, those the hero could win against someone. A side pot the
 * hero is not in is left out of both, so a short all-in that wins its main pot has won everything
 * it could, whatever happens to the side pot. So is a side pot only the hero is left in (the
 * hero's own chips over everyone else's, plus what a folded player left in it), which is the
 * hero's whatever the cards do.
 *
 * - **Equity**: the hero's expected share of the contested pots over every runout, before rake.
 * - **Share won**: what the hero collected, less the pot only the hero is in, over the contested
 *   pots less their part of the rake and jackpot fee (taken, as above, as a fraction of the whole
 *   pot). 1 for winning them all, 0 for nothing; a chopped pot, a hand run twice and won once, or a
 *   main and a side pot that went different ways fall in between.
 *
 * Several readers ask for the same hands' equities; `equity/allInStore.ts` works each out once.
 */

import type { EquitySpot } from '../equity/engine'
import type { HandHistory, Street } from '../format/handHistory'
import { STREETS } from '../format/handHistory'

/** Community cards on the table at the end of each street's betting. */
const DEALT: Record<Street, number> = { preflop: 0, flop: 3, turn: 4, river: 5 }

export interface Pot {
  amount: number
  /** Indices into the spot's `seats`. */
  eligible: number[]
}

export interface AllInSpot {
  handId: string
  /** The street whose betting put the money in. */
  street: Street
  /** Live seats, the hero among them; equity inputs follow this order. */
  seats: number[]
  heroIndex: number
  equity: EquitySpot
  pots: Pot[]
  /** What the hero put in. */
  heroInvested: number
  /** What the hero collected, after rake and jackpot fee. */
  heroWon: number
  /** The hand's rake and jackpot fee, as a fraction of the whole pot. */
  rakeFraction: number
}

/**
 * What a spot's equity results are kept under: the hand, and whose hand it is. The engine's shares
 * are in "hero first" order, so the same hand seen from another account (loaded after clearing
 * this one's) has other shares.
 */
export function spotKey(spot: AllInSpot): string {
  return `${spot.handId}@${spot.seats[spot.heroIndex]}`
}

export type SpotOutcome =
  | { kind: 'spot'; spot: AllInSpot }
  | { kind: 'none' }
  /** An all-in whose opponents' cards were not all shown. */
  | { kind: 'unknownCards' }

export function findAllIn(hand: HandHistory): SpotOutcome {
  const hero = hand.heroSeat
  const folded = new Set<number>()
  let lastStreet: Street | null = null
  for (const street of STREETS) {
    for (const a of hand.streets[street]) if (a.kind === 'fold') folded.add(a.seat)
    if (hand.streets[street].length > 0) lastStreet = street
  }
  if (folded.has(hero)) return { kind: 'none' }
  const live = hand.players.filter(p => !folded.has(p.seat))
  if (live.length < 2) return { kind: 'none' }

  const street = lastStreet ?? 'preflop'
  const board = hand.board
  const dealt = DEALT[street]
  if (board.length <= dealt) return { kind: 'none' }
  if (live.some(p => p.cards === null || p.cards.length < 2)) return { kind: 'unknownCards' }

  // The hero first, then the rest by seat, so the hero is always index 0.
  const ordered = [...live].sort((a, b) => (a.seat === hero ? -1 : b.seat === hero ? 1 : a.seat - b.seat))
  const seats = ordered.map(p => p.seat)
  const invested = new Map(hand.results.map(r => [r.seat, r.invested]))
  const put = (seat: number) => invested.get(seat) ?? 0

  const levels = [...new Set(seats.map(put))].sort((a, b) => a - b)
  const pots: Pot[] = []
  let previous = 0
  for (const level of levels) {
    let amount = 0
    for (const r of hand.results) amount += Math.min(r.invested, level) - Math.min(r.invested, previous)
    const eligible = seats.map((s, i) => (put(s) >= level ? i : -1)).filter(i => i >= 0)
    if (amount > 0) pots.push({ amount, eligible })
    previous = level
  }
  // Chips a folded seat put in beyond every live player's amount still sit in the last pot.
  const above = hand.results.reduce((s, r) => s + Math.max(0, r.invested - previous), 0)
  if (above > 0 && pots.length > 0) pots[pots.length - 1].amount += above

  const total = hand.results.reduce((s, r) => s + r.invested, 0)
  return {
    kind: 'spot',
    spot: {
      handId: hand.id,
      street,
      seats,
      heroIndex: 0,
      equity: {
        hands: ordered.map(p => [p.cards![0], p.cards![1]] as [string, string]),
        board: board.slice(0, dealt),
        pots: pots.map(p => p.eligible),
      },
      pots,
      heroInvested: put(hero),
      heroWon: hand.results.find(r => r.seat === hero)?.won ?? 0,
      rakeFraction: total > 0 ? Math.max(0, hand.rake + hand.jackpotFee) / total : 0,
    },
  }
}

export interface AllInResult {
  /** The hero's all-in EV for the hand, in chips, after rake. */
  ev: number
  /** The hero's expected share of the pots the hero contested, before rake: 0 to 1. */
  equity: number
  /** The share of those pots the hero actually took, after rake: 0 to 1. */
  shareWon: number
}

/**
 * The hero's EV from the equity engine's per-pot shares (`shares[pot][player]`).
 *
 * Equity and the share won are measured on the pots the hero contested: those the hero could win
 * against someone. A side pot only the hero is in (the hero's own chips over everyone else's, plus
 * what a player who folded left in it) was never at risk; counted, it would lift a lost all-in to
 * a high equity and a split. It still counts in the EV, which is chips.
 */
export function allInEv(spot: AllInSpot, shares: number[][]): AllInResult {
  let expected = 0
  let contested = 0
  let expectedContested = 0
  let own = 0
  spot.pots.forEach((pot, p) => {
    const share = shares[p]?.[spot.heroIndex] ?? 0
    expected += share * pot.amount
    if (!pot.eligible.includes(spot.heroIndex)) return
    if (pot.eligible.length === 1) {
      own += pot.amount
    } else {
      contested += pot.amount
      expectedContested += share * pot.amount
    }
  })
  const kept = 1 - spot.rakeFraction
  const afterRake = contested * kept
  return {
    ev: expected * kept - spot.heroInvested,
    equity: contested > 0 ? expectedContested / contested : 0,
    // Clamped: the rake is not split between pots exactly in proportion, so a pot won whole can
    // come out a hair over 1 (or a pot lost, a hair under 0).
    shareWon: afterRake > 0 ? Math.min(1, Math.max(0, (spot.heroWon - own * kept) / afterRake)) : 0,
  }
}

export interface AllInSpots {
  spots: AllInSpot[]
  /** All-ins left as played because an opponent's cards were not shown. */
  unknown: number
}

/** Every hand's all-in spot, and how many all-ins could not be worked out. */
export function collectAllIns(hands: Iterable<HandHistory>): AllInSpots {
  const spots: AllInSpot[] = []
  let unknown = 0
  for (const hand of hands) {
    const found = findAllIn(hand)
    if (found.kind === 'spot') spots.push(found.spot)
    else if (found.kind === 'unknownCards') unknown++
  }
  return { spots, unknown }
}
