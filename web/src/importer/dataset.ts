/**
 * Every hand loaded so far, de-duplicated, and what the analysis reads from it.
 *
 * Loading is additive: each drop adds its hands to what is already loaded. A hand id seen before
 * keeps its first copy, and the second copy must be the same text. Pokerlulu writes a finished
 * hand once, so two zips that overlap in time hold identical copies of the hands they share.
 *
 * A hand whose text could not be read, or failed a consistency check, is left out of every
 * number, and the import report says how many. Ring game hands do not depend on each other, so
 * leaving one out keeps every other hand exact, where counting it could make every total wrong.
 */

import type { HandHistory } from '../format/handHistory'
import type { HandEntry } from './loadFiles'
import type { Exclusion } from './handText'
import { CONSISTENCY_CODES, type ImportWarning } from './warnings'

/** Why a hand that was read is not in the numbers. */
export type LeftOut =
  | Exclusion
  /** Its text could not be read in full, or failed a consistency check (`CONSISTENCY_CODES`). */
  | 'failedChecks'

/**
 * Hands Pokerlulu's text holds but no entry does: a hand whose first line could not be read has no
 * id to keep it by, so all that is left of it is its `handUnreadable` warning in the file's
 * warnings. Pass those warnings, already de-duplicated, to count such hands as left out too.
 */
export function unidentifiedHands(fileWarnings: readonly ImportWarning[]): number {
  return fileWarnings.filter(w => w.code === 'handUnreadable' && w.handId === undefined).length
}

/** Whether a hand's numbers can be trusted: read in full, and every check passed. */
export function passesChecks(entry: HandEntry): boolean {
  return entry.hand !== null && !entry.warnings.some(w => CONSISTENCY_CODES.includes(w.code))
}

/** Whether a hand goes into the numbers. */
function counts(entry: HandEntry): boolean {
  return entry.excluded === null && passesChecks(entry)
}

export interface Merge {
  entries: ReadonlyMap<string, HandEntry>
  /** Hands not loaded before. Only hands that count: none left out. */
  added: number
  /** Hands that were already loaded; again only hands that count. */
  duplicates: number
}

/**
 * Adds `incoming` to `existing`, without changing either. A repeated hand whose text differs from
 * the copy already loaded gets a `duplicateMismatch` warning on that copy, which leaves it out:
 * there is no telling which of the two is right.
 */
export function mergeEntries(existing: ReadonlyMap<string, HandEntry>, incoming: readonly HandEntry[]): Merge {
  const entries = new Map(existing)
  // Ids this load brought in first, and one id per copy of a hand already there. Counted at the
  // end: a later copy that differs can still leave out a hand an earlier one brought in.
  const fresh = new Set<string>()
  const repeats: string[] = []
  for (const entry of incoming) {
    const known = entries.get(entry.id)
    if (!known) {
      entries.set(entry.id, entry)
      fresh.add(entry.id)
      continue
    }
    repeats.push(entry.id)
    if (known.text === entry.text) continue
    const warning: ImportWarning = {
      code: 'duplicateMismatch',
      file: entry.source,
      handId: entry.id,
      detail: `differs from the copy in ${known.source}`,
    }
    const same = (w: ImportWarning) => w.code === warning.code && w.file === warning.file && w.detail === warning.detail
    if (!known.warnings.some(same)) entries.set(entry.id, { ...known, warnings: [...known.warnings, warning] })
  }
  const countsNow = (id: string) => counts(entries.get(id)!)
  return { entries, added: [...fresh].filter(countsNow).length, duplicates: repeats.filter(countsNow).length }
}

export interface HeroName {
  name: string
  hands: number
}

export interface Dataset {
  /** Every hand that counts, in the order it was played. The source of every number. */
  hands: HandHistory[]
  /** Hands read but left out, by reason. */
  excluded: Record<LeftOut, number>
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
  const excluded: Record<LeftOut, number> = { twoMaxTable: 0, otherGame: 0, failedChecks: 0 }
  const heroCounts = new Map<string, number>()
  const warnings: ImportWarning[] = []
  for (const entry of entries) {
    for (const w of entry.warnings) warnings.push(w)
    if (entry.excluded) {
      excluded[entry.excluded]++
      continue
    }
    const hand = entry.hand
    if (!hand || !passesChecks(entry)) {
      excluded.failedChecks++
      continue
    }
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
