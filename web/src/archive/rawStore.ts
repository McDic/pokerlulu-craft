/**
 * Pokerlulu's own responses, merged across every file loaded. This is what the archive keeps.
 *
 * The archive stores these verbatim, never this tool's converted hand histories. A converter bug
 * found later is then fixed by fixing the converter: every past hand is rebuilt from the original
 * data the next time the archive is loaded. Pokerlulu deletes hands after 30 days, so that data
 * cannot be fetched again; anything the converter does not read yet (rabbit-hunt cards,
 * timestamps, table events) is kept for the same reason.
 */

import { findHandColumns } from '../importer/daySummary'
import { asStr } from '../importer/rawExport'

export interface RawStore {
  /** Day (KST, `YYYY-MM-DD`) → that day's `/user/hands/holdem/day/:day` payload. */
  days: ReadonlyMap<string, unknown>
  /** Hand id → its `/user/hands/ring/log/:id` payload. */
  logs: ReadonlyMap<string, unknown>
}

export const EMPTY_STORE: RawStore = { days: new Map(), logs: new Map() }

/** The hand ids a day payload lists. */
export function listedIds(dayPayload: unknown): string[] {
  const ids = findHandColumns(dayPayload)?.ids
  if (!Array.isArray(ids)) return []
  const out: string[] = []
  for (const raw of ids) {
    const id = asStr(raw)
    if (id !== null) out.push(id)
  }
  return out
}

/** Every hand the store knows of: listed in a day, or with a log, or both. */
export function handIds(store: RawStore): Set<string> {
  const ids = new Set(store.logs.keys())
  for (const data of store.days.values()) for (const id of listedIds(data)) ids.add(id)
  return ids
}

export interface StoreMerge {
  store: RawStore
  /** Hands not known before, with or without a log. */
  newHands: number
  /** Action logs not loaded before, including logs of hands that were already listed. */
  newLogs: number
}

/**
 * Folds `incoming` into `existing`, without changing either.
 *
 * A hand's log never changes once the hand is over, so a log already present is kept. A day can
 * change: an export taken during the day lists only the hands played so far. Of two copies of a
 * day, the one listing more hands is kept (the existing one on a tie).
 */
export function mergeStores(existing: RawStore, incoming: RawStore): StoreMerge {
  const known = handIds(existing)

  const days = new Map(existing.days)
  for (const [day, data] of incoming.days) {
    if (!days.has(day) || listedIds(data).length > listedIds(days.get(day)).length) days.set(day, data)
  }

  const logs = new Map(existing.logs)
  let newLogs = 0
  for (const [id, log] of incoming.logs) {
    if (logs.has(id)) continue
    logs.set(id, log)
    newLogs++
  }

  const store: RawStore = { days, logs }
  let newHands = 0
  for (const id of handIds(store)) if (!known.has(id)) newHands++
  return { store, newHands, newLogs }
}
