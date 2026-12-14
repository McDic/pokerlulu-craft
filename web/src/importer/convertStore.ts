/**
 * Raw Pokerlulu data in, hand histories (and Pokerlulu's summaries of them) out.
 *
 * Run over everything loaded, every time something is loaded. Nothing converted is ever stored,
 * so a converter fix applies to every hand, archived or new.
 */

import type { RawStore } from '../archive/rawStore'
import { cardsFromLog, sameCards } from '../format/cards'
import type { HandHistory, ReportedHand } from '../format/handHistory'
import { convertLog } from './convertLog'
import type { SummaryRow } from './daySummary'
import { decodeDay, toReported } from './daySummary'
import { asObj, asStr } from './rawExport'
import type { ImportWarning } from './warnings'

/** Hands and Pokerlulu's summaries of them. */
export interface Dataset {
  /** Rebuilt hand histories: every hand with a full action log. The source of every number. */
  hands: HandHistory[]
  /** Pokerlulu's own one-line summaries of every hand it listed. Reference only. */
  reported: ReportedHand[]
}

export interface Converted extends Dataset {
  warnings: ImportWarning[]
}

/** Chronological, with the per-table hand counter breaking ties between same-second hands. */
export function compareHands(a: HandHistory, b: HandHistory): number {
  return a.startedAt - b.startedAt || a.handNum - b.handNum || a.id.localeCompare(b.id)
}

export function compareReported(a: ReportedHand, b: ReportedHand): number {
  return a.at - b.at || (a.handNum ?? 0) - (b.handNum ?? 0) || a.id.localeCompare(b.id)
}

export function convertStore(store: RawStore): Converted {
  const warnings: ImportWarning[] = []

  // Day summaries: hero lookup, table numbers, and Pokerlulu's figures for the reference line.
  const summaries = new Map<string, SummaryRow>()
  const reported = new Map<string, ReportedHand>()
  for (const day of [...store.days.keys()].sort()) {
    const decoded = decodeDay(day, store.days.get(day))
    if (decoded.problem) warnings.push({ code: 'dayUnreadable', detail: `${day}: ${decoded.problem}` })
    for (const row of decoded.rows) {
      summaries.set(row.id, row)
      const r = toReported(row)
      if (r) reported.set(r.id, r)
    }
  }

  const heroUid = findHeroUid(store.logs, summaries)

  // Hands without a log are not a warning: during a backfill that is most of them.
  const hands: HandHistory[] = []
  for (const [id, raw] of store.logs) {
    const { hand, warnings: w } = convertLog(id, raw, { heroUid, summary: summaries.get(id) })
    warnings.push(...w)
    if (hand) hands.push(hand)
  }

  return {
    hands: hands.sort(compareHands),
    reported: [...reported.values()].sort(compareReported),
    warnings,
  }
}

/**
 * The account the data belongs to.
 *
 * Every log lists everyone at the table, and the summary gives the hero's hole cards; the seat
 * holding those exact cards is the hero. The uid that matches most often is taken for every hand,
 * including hands whose summary row is missing. A hand where that uid is absent still falls back
 * to matching its own hole cards (see {@link convertLog}).
 */
export function findHeroUid(
  logs: ReadonlyMap<string, unknown>,
  summaries: ReadonlyMap<string, SummaryRow>
): string | null {
  const votes = new Map<string, number>()
  for (const [id, raw] of logs) {
    const hole = summaries.get(id)?.hole
    if (!hole) continue
    const entries = asObj(raw)?.log
    if (!Array.isArray(entries)) continue
    for (const entry of entries) {
      const e = asObj(entry)
      if (e?.cmd !== 'player') continue
      const list = asObj(e.data)?.playerInfo
      if (!Array.isArray(list)) continue
      for (const p of list) {
        const player = asObj(p)
        const cards = player && cardsFromLog(player.hand)
        const uid = player && asStr(player.uid)
        if (uid && cards && cards.length >= 2 && sameCards(cards.slice(0, 2), hole)) {
          votes.set(uid, (votes.get(uid) ?? 0) + 1)
        }
      }
    }
  }
  let best: string | null = null
  let bestVotes = 0
  for (const [uid, n] of votes) {
    if (n > bestVotes) {
      best = uid
      bestVotes = n
    }
  }
  return best
}
