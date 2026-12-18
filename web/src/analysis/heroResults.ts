/**
 * The hero's results, rebuilt hand by hand from the settled pots.
 *
 * ## Rake and jackpot fee
 *
 * Both come out of the pot before it is paid out. The hero pays them only out of pots the hero
 * wins, so the hero's share of each is its total times the hero's share of what was paid out.
 * That is the counterfactual that matters ("how much more would I have won without it"), and the
 * rake is the number Pokercraft-style dashboards leave out when they show winnings before rake as
 * if they were winnings. Both are costs, so both are already taken out of `net`; each is also
 * counted on its own, so the bill is visible.
 *
 * ## Jackpot payouts
 *
 * A jackpot is paid into the winner's stack, but not out of the pot the hand was played for: it
 * is a lottery prize for making a rare hand. It is kept out of `net` and every rate built on it,
 * and counted on its own instead, so one lucky hand does not read as a better win rate.
 */

import type { HandHistory } from '../format/handHistory'
import { resultAt } from '../format/handHistory'

export interface HeroHand {
  hand: HandHistory
  /** Chips won or lost, after rake and jackpot fee. Jackpot payouts are not in it. */
  net: number
  /** The part of this hand's rake that came out of the hero's winnings. */
  rakePaid: number
  /** The part of this hand's jackpot fee that came out of the hero's winnings. */
  jackpotFeePaid: number
  /** A jackpot paid to the hero for this hand. Not part of `net`. */
  jackpot: number
}

/** One entry per hand, in the order given (the dataset's: as played). */
export function heroHands(hands: readonly HandHistory[]): HeroHand[] {
  const out: HeroHand[] = []
  for (const hand of hands) {
    const mine = resultAt(hand, hand.heroSeat)
    if (!mine) continue
    const paidOut = hand.results.reduce((s, r) => s + r.won, 0)
    const share = paidOut > 0 && mine.won > 0 ? mine.won / paidOut : 0
    out.push({
      hand,
      net: mine.net,
      rakePaid: hand.rake * share,
      jackpotFeePaid: hand.jackpotFee * share,
      jackpot: mine.jackpot,
    })
  }
  return out
}

export interface Stake {
  sb: number
  bb: number
  hands: number
}

export interface Headline {
  hands: number
  firstAt: number | null
  lastAt: number | null
  /** Table sessions played: Pokerlulu writes one text file per session. */
  sessions: number
  stakes: Stake[]
  netChips: number
  netBb: number
  /** Big blinds won per 100 hands, after rake and jackpot fee. */
  bb100: number
  rakeChips: number
  rakeBb: number
  /** Big blinds won per 100 hands if no rake had been taken. */
  bb100BeforeRake: number
  jackpotFeeChips: number
  jackpotFeeBb: number
  /** Jackpots won: how many, and what they paid. Not in any of the numbers above. */
  jackpots: number
  jackpotChips: number
  jackpotBb: number
}

export function headline(heroes: readonly HeroHand[]): Headline {
  let netChips = 0
  let netBb = 0
  let rakeChips = 0
  let rakeBb = 0
  let feeChips = 0
  let feeBb = 0
  let jackpots = 0
  let jackpotChips = 0
  let jackpotBb = 0
  let firstAt: number | null = null
  let lastAt: number | null = null
  const sessions = new Set<string>()
  const stakes = new Map<string, Stake>()

  for (const { hand, net, rakePaid, jackpotFeePaid, jackpot } of heroes) {
    netChips += net
    rakeChips += rakePaid
    feeChips += jackpotFeePaid
    if (jackpot > 0) {
      jackpots++
      jackpotChips += jackpot
    }
    if (hand.bb > 0) {
      netBb += net / hand.bb
      rakeBb += rakePaid / hand.bb
      feeBb += jackpotFeePaid / hand.bb
      jackpotBb += jackpot / hand.bb
    }
    if (hand.startedAt > 0) {
      firstAt = firstAt === null ? hand.startedAt : Math.min(firstAt, hand.startedAt)
      lastAt = lastAt === null ? hand.startedAt : Math.max(lastAt, hand.startedAt)
    }
    sessions.add(hand.source)
    const key = `${hand.sb}/${hand.bb}`
    const stake = stakes.get(key) ?? { sb: hand.sb, bb: hand.bb, hands: 0 }
    stake.hands++
    stakes.set(key, stake)
  }

  const hands = heroes.length
  const per100 = (bb: number) => (hands > 0 ? (bb / hands) * 100 : 0)
  return {
    hands,
    firstAt,
    lastAt,
    sessions: sessions.size,
    stakes: [...stakes.values()].sort((a, b) => a.bb - b.bb || a.sb - b.sb),
    netChips,
    netBb,
    bb100: per100(netBb),
    rakeChips,
    rakeBb,
    bb100BeforeRake: per100(netBb + rakeBb),
    jackpotFeeChips: feeChips,
    jackpotFeeBb: feeBb,
    jackpots,
    jackpotChips,
    jackpotBb,
  }
}
