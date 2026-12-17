/**
 * Every hand loaded so far, de-duplicated, and what the analysis reads from it.
 *
 * Loading is additive: each drop adds its hands to what is already loaded. A hand id seen before
 * keeps its first copy, and the second copy must be the same text. Pokerlulu writes a finished
 * hand once, so two zips that overlap in time hold identical copies of the hands they share.
 */

import type { HandHistory } from '../format/handHistory'
import type { HandEntry } from './loadFiles'
import type { Exclusion } from './handText'
import type { ImportWarning } from './warnings'

export interface Merge {
  entries: ReadonlyMap<string, HandEntry>
  /** Hands not loaded before. Only hands that count: none left out, none unreadable. */
  added: number
  /** Hands that were already loaded; again only hands that count. */
  duplicates: number
  /** Repeated hands whose text differs from the copy already loaded. */
  warnings: ImportWarning[]
}

/** Adds `incoming` to `existing`, without changing either. */
export function mergeEntries(existing: ReadonlyMap<string, HandEntry>, incoming: readonly HandEntry[]): Merge {
  const entries = new Map(existing)
  const warnings: ImportWarning[] = []
  let added = 0
  let duplicates = 0
  for (const entry of incoming) {
    const counts = entry.hand !== null && entry.excluded === null
    const known = entries.get(entry.id)
    if (!known) {
      entries.set(entry.id, entry)
      if (counts) added++
      continue
    }
    if (counts) duplicates++
    if (known.text !== entry.text) {
      warnings.push({
        code: 'duplicateMismatch',
        file: entry.source,
        handId: entry.id,
        detail: `differs from the copy in ${known.source}`,
      })
    }
  }
  return { entries, added, duplicates, warnings }
}

export interface HeroName {
  name: string
  hands: number
}

export interface Dataset {
  /** Every hand that counts, in the order it was played. The source of every number. */
  hands: HandHistory[]
  /** Hands read but left out on purpose, by reason. */
  excluded: Record<Exclusion, number>
  /** The names the hands deal the hero's cards to, most hands first. */
  heroes: HeroName[]
  /** Problems found in the hands, plus `multipleHeroes` when there is more than one hero name. */
  warnings: ImportWarning[]
}

/** Chronological; the hand id breaks ties between hands at different tables in the same second. */
export function compareHands(a: HandHistory, b: HandHistory): number {
  return a.startedAt - b.startedAt || a.id.localeCompare(b.id)
}

export function buildDataset(entries: Iterable<HandEntry>): Dataset {
  const hands: HandHistory[] = []
  const excluded: Record<Exclusion, number> = { twoMaxTable: 0, otherGame: 0 }
  const heroCounts = new Map<string, number>()
  const warnings: ImportWarning[] = []
  for (const entry of entries) {
    warnings.push(...entry.warnings)
    if (entry.excluded) excluded[entry.excluded]++
    const hand = entry.hand
    if (!hand || entry.excluded) continue
    hands.push(hand)
    const name = hand.players.find(p => p.seat === hand.heroSeat)?.name ?? ''
    heroCounts.set(name, (heroCounts.get(name) ?? 0) + 1)
  }
  const heroes = [...heroCounts]
    .map(([name, n]) => ({ name, hands: n }))
    .sort((a, b) => b.hands - a.hands || a.name.localeCompare(b.name))
  // Every file in one zip comes from one account, so two names most likely mean the nickname
  // changed, or that someone else's zip was loaded too. Either way every hand is kept: the
  // report says which names there are, and how many hands each has.
  if (heroes.length > 1) {
    warnings.push({ code: 'multipleHeroes', detail: heroes.map(h => `${h.name} (${h.hands})`).join(', ') })
  }
  return { hands: hands.sort(compareHands), excluded, heroes, warnings }
}
