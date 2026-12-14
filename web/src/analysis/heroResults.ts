/**
 * The hero's results: rebuilt hand by hand from the settled pots, with Pokerlulu's own per-hand
 * figures alongside as a reference.
 *
 * ## Strict and reference
 *
 * Every *rebuilt* number comes from a {@link HandHistory} — a hand whose full action log was
 * downloaded and settled seat by seat. Pokerlulu's day view also lists a profit for every hand,
 * including the many whose log has not been downloaded yet (a first backfill takes hours) or can
 * no longer be (after 30 days). Those figures are drawn as a separate reference line and counted
 * separately; they never fill a gap in the rebuilt numbers.
 *
 * Both live on one timeline of every known hand, so the two lines share an x axis: "the n-th hand
 * you played", whether or not its log is in.
 *
 * ## Rake
 *
 * A hand's rake is whatever the pot lost between chips going in and chips coming out. The hero
 * pays it only out of pots the hero wins, so the hero's share is the rake times the hero's share
 * of what was paid out. That is the counterfactual that matters — "how much more would I have
 * won without rake" — and it is the number Pokercraft-style dashboards leave out when they show
 * winnings before rake as if they were winnings.
 */

import type { HandHistory, ReportedHand } from '../format/handHistory'
import { resultAt } from '../format/handHistory'

export interface HeroHand {
  hand: HandHistory
  /** Chips won or lost, after rake. */
  net: number
  /** The part of this hand's rake that came out of the hero's winnings. */
  rakePaid: number
}

/** Hands where the hero was identified. */
export function heroHands(hands: readonly HandHistory[]): HeroHand[] {
  const out: HeroHand[] = []
  for (const hand of hands) {
    const mine = resultAt(hand, hand.heroSeat)
    if (!mine) continue
    const paidOut = hand.results.reduce((s, r) => s + r.won, 0)
    const rakePaid = hand.rake > 0 && paidOut > 0 && mine.won > 0 ? (hand.rake * mine.won) / paidOut : 0
    out.push({ hand, net: mine.net, rakePaid })
  }
  return out
}

/** One hand on the shared timeline: rebuilt, reported by Pokerlulu, or both. */
export interface TimelineEntry {
  id: string
  /** Sort key, epoch ms. Pokerlulu's day-view time when known, so both lines order hands alike. */
  at: number
  hero: HeroHand | null
  reported: ReportedHand | null
}

export function buildTimeline(heroes: readonly HeroHand[], reported: readonly ReportedHand[]): TimelineEntry[] {
  const byId = new Map<string, TimelineEntry>()
  for (const r of reported) byId.set(r.id, { id: r.id, at: r.at, hero: null, reported: r })
  for (const h of heroes) {
    const entry = byId.get(h.hand.id)
    if (entry) entry.hero = h
    else byId.set(h.hand.id, { id: h.hand.id, at: h.hand.startedAt, hero: h, reported: null })
  }
  const handNum = (e: TimelineEntry) => e.reported?.handNum ?? e.hero?.hand.handNum ?? 0
  return [...byId.values()].sort((a, b) => a.at - b.at || handNum(a) - handNum(b) || a.id.localeCompare(b.id))
}

export interface Stake {
  sb: number
  bb: number
  hands: number
}

export interface Headline {
  // ---- Rebuilt from hand histories (strict) ----
  hands: number
  firstAt: number | null
  lastAt: number | null
  /** Distinct tables (game id + table index) played. */
  tables: number
  stakes: Stake[]
  netChips: number
  netBb: number
  /** Big blinds won per 100 hands, after rake. */
  bb100: number
  rakeChips: number
  rakeBb: number
  /** Big blinds won per 100 hands if no rake had been taken. */
  bb100BeforeRake: number

  /** Every known hand, rebuilt or not. */
  totalHands: number
  /** Pokerlulu's own figures over every hand it listed, or null if none were loaded. */
  reference: Reference | null
  /** Pokerlulu against the rebuilt result, over the hands that have both. */
  overlap: Overlap | null
}

export interface Reference {
  hands: number
  chips: number
  bb: number
  bb100: number
}

export interface Overlap {
  hands: number
  pokerluluChips: number
  oursChips: number
  /** Hands where Pokerlulu's profit differs from the rebuilt one. */
  mismatchedHands: number
}

export function headline(timeline: readonly TimelineEntry[]): Headline {
  let hands = 0
  let netChips = 0
  let netBb = 0
  let rakeChips = 0
  let rakeBb = 0
  let firstAt: number | null = null
  let lastAt: number | null = null
  const tables = new Set<string>()
  const stakes = new Map<string, Stake>()

  let refHands = 0
  let refChips = 0
  let refBb = 0

  let overlapHands = 0
  let overlapPokerlulu = 0
  let overlapOurs = 0
  let mismatched = 0

  for (const { hero, reported } of timeline) {
    if (hero) {
      const { hand, net, rakePaid } = hero
      hands++
      netChips += net
      rakeChips += rakePaid
      if (hand.bb > 0) {
        netBb += net / hand.bb
        rakeBb += rakePaid / hand.bb
      }
      if (hand.startedAt > 0) {
        firstAt = firstAt === null ? hand.startedAt : Math.min(firstAt, hand.startedAt)
        lastAt = lastAt === null ? hand.startedAt : Math.max(lastAt, hand.startedAt)
      }
      tables.add(`${hand.gameId}#${hand.tableIdx}`)
      const key = `${hand.sb}/${hand.bb}`
      const stake = stakes.get(key) ?? { sb: hand.sb, bb: hand.bb, hands: 0 }
      stake.hands++
      stakes.set(key, stake)
    }
    if (reported) {
      refHands++
      refChips += reported.profit
      refBb += reported.profit / reported.bb
    }
    if (hero && reported) {
      overlapHands++
      overlapPokerlulu += reported.profit
      overlapOurs += hero.net
      if (reported.profit !== hero.net) mismatched++
    }
  }

  return {
    hands,
    firstAt,
    lastAt,
    tables: tables.size,
    stakes: [...stakes.values()].sort((a, b) => a.bb - b.bb || a.sb - b.sb),
    netChips,
    netBb,
    bb100: hands > 0 ? (netBb / hands) * 100 : 0,
    rakeChips,
    rakeBb,
    bb100BeforeRake: hands > 0 ? ((netBb + rakeBb) / hands) * 100 : 0,
    totalHands: timeline.length,
    reference:
      refHands > 0 ? { hands: refHands, chips: refChips, bb: refBb, bb100: (refBb / refHands) * 100 } : null,
    overlap:
      overlapHands > 0
        ? {
            hands: overlapHands,
            pokerluluChips: overlapPokerlulu,
            oursChips: overlapOurs,
            mismatchedHands: mismatched,
          }
        : null,
  }
}
