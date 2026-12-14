/**
 * Decoding a `/user/hands/holdem/day/:day` payload.
 *
 * The payload is columnar: parallel arrays indexed by hand, plus a `sessions` table the hands point
 * into. Times are delta-encoded — `start` is epoch seconds and `gap[i]` the seconds since the
 * previous hand. This mirrors how Pokerlulu's own client unpacks it.
 *
 * The summary is used for three things only: finding the hero's seat in each log (by matching hole
 * cards), the table number, and Pokerlulu's reported profit — kept as {@link ReportedHand}s, a
 * reference line beside the rebuilt results. Rebuilt results are never read from it.
 */

import { parseCardString } from '../format/cards'
import type { Card, ReportedHand } from '../format/handHistory'
import { asNum, asObj, asStr } from './rawExport'

export interface SummaryRow {
  id: string
  day: string
  gameId: string | null
  tableIdx: number | null
  tableNo: number | null
  tableKind: string | null
  handNum: number | null
  /** Epoch milliseconds. */
  at: number | null
  position: string | null
  hole: Card[] | null
  /** The first run's board, as far as it was dealt. */
  board: Card[] | null
  sb: number | null
  bb: number | null
  pot: number | null
  runs: number | null
  profit: number | null
  ev: number | null
  equity: number | null
}

export interface DecodedDay {
  rows: SummaryRow[]
  /** Why the payload could not be read, or null. */
  problem: string | null
}

const at = (column: unknown, i: number): unknown => (Array.isArray(column) ? column[i] : undefined)

/**
 * The columnar table (`{ ids: [...], ... }`) inside a payload, looked for a few levels down in
 * case it arrived wrapped in one more envelope. Same search as the collector's.
 */
export function findHandColumns(payload: unknown, depth = 0): Record<string, unknown> | null {
  const obj = asObj(payload)
  if (!obj || depth > 3) return null
  if (Array.isArray(obj.ids)) return obj
  for (const key of ['data', 'result', 'hands', 'summary']) {
    const found = findHandColumns(obj[key], depth + 1)
    if (found) return found
  }
  return null
}

export function decodeDay(day: string, data: unknown): DecodedDay {
  const d = findHandColumns(data)
  if (!d || !Array.isArray(d.ids)) {
    const top = asObj(data)
    const keys = top ? Object.keys(top).join(', ') : typeof data
    return { rows: [], problem: `no "ids" column (found: ${keys})` }
  }

  const sessions = Array.isArray(d.sessions) ? d.sessions.map(asObj) : []
  let clock = asNum(d.start)
  const rows: SummaryRow[] = []

  for (let i = 0; i < d.ids.length; i++) {
    const id = asStr(d.ids[i])
    const gap = asNum(at(d.gap, i)) ?? 0
    if (clock !== null) clock += gap
    if (id === null) continue

    const sessionIndex = asNum(at(d.ses, i))
    const session = sessionIndex === null ? null : (sessions[sessionIndex] ?? null)
    const holeText = asStr(at(d.hole, i))
    const boardText = asStr(at(d.board, i))
    const profit = asNum(at(d.profit, i))

    rows.push({
      id,
      day: asStr(d.day) ?? day,
      gameId: session ? asStr(session.gameId) : null,
      tableIdx: session ? asNum(session.tableIdx) : null,
      tableNo: session ? asNum(session.tableNo) : null,
      tableKind: session ? asStr(session.tableKind) : null,
      handNum: asNum(at(d.handNum, i)),
      at: clock === null ? null : clock * 1000,
      position: asStr(at(d.position, i)),
      hole: holeText ? parseCardString(holeText) : null,
      board: boardText === null ? null : parseCardString(boardText),
      sb: session ? asNum(session.sb) : null,
      bb: session ? asNum(session.bb) : null,
      pot: asNum(at(d.pot, i)),
      runs: asNum(at(d.runs, i)),
      profit,
      // Pokerlulu's client falls back to the plain profit when there is no EV entry.
      ev: asNum(at(d.ev, i)) ?? profit,
      equity: asNum(at(d.equity, i)),
    })
  }

  return { rows, problem: null }
}

/** A summary row as reference data, or null if it lacks what the reference line needs. */
export function toReported(row: SummaryRow): ReportedHand | null {
  if (row.profit === null || row.at === null || !row.bb) return null
  return {
    id: row.id,
    at: row.at,
    gameId: row.gameId,
    tableNo: row.tableNo,
    handNum: row.handNum,
    sb: row.sb ?? row.bb / 2,
    bb: row.bb,
    position: row.position,
    hole: row.hole,
    pot: row.pot,
    profit: row.profit,
    ev: row.ev,
    equity: row.equity,
    runs: row.runs ?? 1,
  }
}
