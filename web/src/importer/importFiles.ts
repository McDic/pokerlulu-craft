/**
 * Files in, raw Pokerlulu data out.
 *
 * Two kinds of file are accepted, told apart by their `format` field: the collector's export and
 * this tool's archive. Both hold the same thing, Pokerlulu's responses verbatim, so loading only
 * gathers them; converting them into hand histories is {@link convertStore}'s job. Either kind may
 * be gzipped, recognised by its first bytes rather than its name.
 */

import { ARCHIVE_VERSION, isArchive } from '../archive/archive'
import { gunzipText, isGzip } from '../archive/gzip'
import type { RawStore } from '../archive/rawStore'
import { EMPTY_STORE, handIds, mergeStores } from '../archive/rawStore'
import { asObj, isRawExport } from './rawExport'
import type { RawExport } from './rawExport'
import type { ImportWarning } from './warnings'

export type FileKind = 'export' | 'archive' | 'unreadable'

export interface FileReport {
  name: string
  kind: FileKind
  /** Hands with a full action log in this file. */
  hands: number
  /** Hands Pokerlulu's day summaries in this file list, with or without a log. */
  reported: number
}

export interface LoadResult {
  store: RawStore
  files: FileReport[]
  /** Problems with the files themselves. Problems with hands come from converting the store. */
  warnings: ImportWarning[]
}

export async function loadFiles(files: readonly File[]): Promise<LoadResult> {
  let store = EMPTY_STORE
  const reports: FileReport[] = []
  const warnings: ImportWarning[] = []
  for (const file of files) {
    const result = await loadBytes(file.name, new Uint8Array(await file.arrayBuffer()))
    store = mergeStores(store, result.store).store
    reports.push(...result.files)
    warnings.push(...result.warnings)
  }
  return { store, files: reports, warnings }
}

export async function loadBytes(name: string, bytes: Uint8Array<ArrayBuffer>): Promise<LoadResult> {
  if (!isGzip(bytes)) return loadText(name, new TextDecoder().decode(bytes))
  let text: string
  try {
    text = await gunzipText(bytes)
  } catch {
    return unreadable(name, 'damaged gzip data')
  }
  return loadText(name, text)
}

export function loadText(name: string, text: string): LoadResult {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return unreadable(name, 'not JSON')
  }
  if (isRawExport(parsed)) return fromExport(name, parsed)
  if (isArchive(parsed)) {
    if (parsed.version === 1) {
      return unreadable(name, 'archive version 1 held converted hands only; load the export files it was made from')
    }
    if (parsed.version !== ARCHIVE_VERSION) {
      return unreadable(name, `archive version ${String(parsed.version)} is newer than this page`)
    }
    return fromParts(name, 'archive', parsed.days, parsed.logs, [])
  }
  return unreadable(name, 'not a Pokerlulu Craft export or archive')
}

function unreadable(name: string, detail: string): LoadResult {
  return {
    store: EMPTY_STORE,
    files: [{ name, kind: 'unreadable', hands: 0, reported: 0 }],
    warnings: [{ code: 'fileUnreadable', file: name, detail }],
  }
}

function fromExport(name: string, exp: RawExport): LoadResult {
  const warnings: ImportWarning[] = []
  if (exp.complete === false) warnings.push({ code: 'exportIncomplete', file: name })
  if (exp.failures && exp.failures.length > 0) {
    warnings.push({
      code: 'collectorFailures',
      file: name,
      detail: `${exp.failures.length} request(s), e.g. ${exp.failures[0].message}`,
    })
  }
  return fromParts(name, 'export', exp.days, exp.logs, warnings)
}

/** `days` and `logs` as both file kinds write them, checked only as far as the envelope. */
function fromParts(
  name: string,
  kind: 'export' | 'archive',
  rawDays: unknown,
  rawLogs: unknown,
  warnings: ImportWarning[]
): LoadResult {
  const days = new Map<string, unknown>()
  ;(Array.isArray(rawDays) ? rawDays : []).forEach((entry, i) => {
    const e = asObj(entry)
    if (e && typeof e.day === 'string') days.set(e.day, e.data)
    else warnings.push({ code: 'dayUnreadable', file: name, detail: `days[${i}] has no day` })
  })
  const logs = new Map(Object.entries(asObj(rawLogs) ?? {}))
  const store: RawStore = { days, logs }
  const listed = handIds({ days, logs: new Map() }).size
  return { store, files: [{ name, kind, hands: logs.size, reported: listed }], warnings }
}
