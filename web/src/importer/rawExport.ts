/**
 * The file `collector/pokerlulu-export.js` downloads: Pokerlulu's responses, verbatim.
 *
 * Nothing here is trusted to have a particular shape beyond the envelope the collector itself
 * writes. The payloads inside are whatever Pokerlulu returned, so every reader of them checks what
 * it touches and reports what it could not read.
 */

export const EXPORT_FORMAT = 'pokerlulu-craft'

export interface RawExport {
  format: typeof EXPORT_FORMAT
  kind: 'ring'
  version: number
  exportedAt?: string
  /** False when the export was stopped early or aborted. */
  complete?: boolean
  /** One entry per day: the `/user/hands/holdem/day/:day` payload. */
  days: Array<{ day: string; data: unknown }>
  /** Hand id → the `/user/hands/ring/log/:id` payload. */
  logs: Record<string, unknown>
  failures?: Array<{ path: string | null; status: number | null; message: string }>
}

export function isRawExport(value: unknown): value is RawExport {
  if (value === null || typeof value !== 'object') return false
  const v = value as Record<string, unknown>
  return (
    v.format === EXPORT_FORMAT &&
    Array.isArray(v.days) &&
    v.logs !== null &&
    typeof v.logs === 'object'
  )
}

/** Narrowing helpers for reading untyped payloads without a cast at every access. */
export type Obj = Record<string, unknown>

export function asObj(value: unknown): Obj | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Obj) : null
}

export function asNum(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

export function asStr(value: unknown): string | null {
  if (typeof value === 'string') return value
  if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  return null
}

export function numArray(value: unknown): number[] {
  return Array.isArray(value) ? value.map(v => asNum(v) ?? 0) : []
}

/** Timestamps arrive as epoch seconds in some payloads and milliseconds in others. */
export function toEpochMs(value: unknown): number | null {
  const n = asNum(value)
  if (n === null || n <= 0) return null
  return n < 1e12 ? n * 1000 : n
}
