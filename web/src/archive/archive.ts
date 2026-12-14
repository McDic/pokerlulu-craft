/**
 * The archive file: every hand ever loaded, as Pokerlulu sent it, in one gzipped JSON file.
 *
 * Pokerlulu deletes ring-game hands after 30 days, so the history only survives if it is kept
 * here. The archive holds the same two things an export does, `days` and `logs`, merged across
 * every export loaded (see {@link mergeStores}), so it is read by the same code. Hand histories are
 * rebuilt from it on every load and never stored: fixing the converter fixes every archived hand.
 *
 *   { "format": "pokerlulu-craft-archive", "version": 2, "createdAt": "…",
 *     "days": [{ "day": "2026-12-01", "data": … }, …],   oldest first
 *     "logs": { "<hand id>": …, … } }                   by hand id
 *
 * Version 1 stored converted hand histories instead, and is no longer read.
 */

import { gzipText } from './gzip'
import type { RawStore } from './rawStore'

export const ARCHIVE_FORMAT = 'pokerlulu-craft-archive'
export const ARCHIVE_VERSION = 2

export interface ArchiveHeader {
  format: typeof ARCHIVE_FORMAT
  version: unknown
}

export function isArchive(value: unknown): value is ArchiveHeader & Record<string, unknown> {
  return (
    value !== null &&
    typeof value === 'object' &&
    (value as { format?: unknown }).format === ARCHIVE_FORMAT
  )
}

const byNumericId = new Intl.Collator('en', { numeric: true }).compare

function sortedDays(store: RawStore): string[] {
  return [...store.days.keys()].sort()
}

/**
 * The archive's JSON text, one day or one log at a time. The same store always gives the same
 * text, apart from `createdAt`.
 */
export function* archivePieces(store: RawStore, now = new Date()): Generator<string> {
  yield `{"format":${JSON.stringify(ARCHIVE_FORMAT)},"version":${ARCHIVE_VERSION},` +
    `"createdAt":${JSON.stringify(now.toISOString())},"days":[`
  let first = true
  for (const day of sortedDays(store)) {
    yield (first ? '' : ',') + JSON.stringify({ day, data: store.days.get(day) ?? null })
    first = false
  }
  yield '],"logs":{'
  first = true
  for (const id of [...store.logs.keys()].sort(byNumericId)) {
    yield (first ? '' : ',') + JSON.stringify(id) + ':' + JSON.stringify(store.logs.get(id) ?? null)
    first = false
  }
  yield '}}'
}

/** The archive file's contents, gzipped. */
export async function encodeArchive(store: RawStore, now = new Date()): Promise<Blob> {
  return new Blob(await gzipText(archivePieces(store, now)), { type: 'application/gzip' })
}

/** `pokerlulu-craft-archive_<first day>_<last day>.json.gz`, from the days it holds. */
export function archiveFileName(store: RawStore): string {
  const days = sortedDays(store)
  if (days.length === 0) return 'pokerlulu-craft-archive.json.gz'
  return `pokerlulu-craft-archive_${days[0]}_${days[days.length - 1]}.json.gz`
}
