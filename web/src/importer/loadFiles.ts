/**
 * Files in, hands out.
 *
 * Pokerlulu's hand history download is a zip of `.txt` files, one per table session (named like
 * `홀덤 1_261217_2249.txt`). Either the zip as downloaded or the `.txt` files from inside it can be
 * dropped in; a zip is recognised by its first bytes, not by its name.
 *
 * Text is decoded as UTF-8 and nothing else: table names, file names and the hero's nickname are
 * Korean, and a file that is not valid UTF-8 is reported rather than read with broken characters.
 *
 * Nothing is kept between visits. Pokerlulu only offers recent hands, so the zips themselves are
 * the archive: keep each one, and drop them all in together. A hand in more than one of them (zips
 * that overlap in time) is counted once, by its hand id.
 */

import type JSZip from 'jszip'
import type { HandHistory } from '../format/handHistory'
import type { Exclusion } from './handText'
import { parseHand, splitHands } from './handText'
import type { ImportWarning } from './warnings'

export type FileKind = 'zip' | 'text' | 'unreadable'

export interface FileReport {
  name: string
  kind: FileKind
  /** Text files read: the `.txt` files inside a zip, or 1 for a text file. */
  texts: number
  /** Hands found in it, before duplicates are removed. */
  hands: number
}

/** One hand as read, whether or not it made it into the numbers. */
export interface HandEntry {
  id: string
  /** The hand's text exactly as read. A second copy of the same hand must match it. */
  text: string
  /** The text file it came from. */
  source: string
  hand: HandHistory | null
  excluded: Exclusion | null
  warnings: ImportWarning[]
}

export interface LoadResult {
  entries: HandEntry[]
  files: FileReport[]
  /** Problems with the files themselves, and with hands whose id could not be read. */
  warnings: ImportWarning[]
}

const utf8 = new TextDecoder('utf-8', { fatal: true })

/** Appends one by one: spreading a long list into `push` overflows the argument limit. */
function append<T>(target: T[], items: readonly T[]): void {
  for (const item of items) target.push(item)
}

/** Reads every file. One that cannot be read is reported and the rest still load. */
export async function loadFiles(files: readonly File[]): Promise<LoadResult> {
  const out: LoadResult = { entries: [], files: [], warnings: [] }
  for (const file of files) {
    let result: LoadResult
    try {
      // A folder dragged in, or a file moved since it was picked, fails here.
      result = await loadBytes(file.name, new Uint8Array(await file.arrayBuffer()))
    } catch (error) {
      result = unreadable(file.name, error instanceof Error && error.message ? `could not be read: ${error.message}` : 'could not be read')
    }
    append(out.entries, result.entries)
    append(out.files, result.files)
    append(out.warnings, result.warnings)
  }
  return out
}

/** `PK\x03\x04` (a zip's first entry) or `PK\x05\x06` (an empty zip). */
function isZip(bytes: Uint8Array): boolean {
  return bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && (bytes[2] === 3 || bytes[2] === 5)
}

export async function loadBytes(name: string, bytes: Uint8Array): Promise<LoadResult> {
  if (!isZip(bytes)) {
    let text: string
    try {
      text = utf8.decode(bytes)
    } catch {
      return unreadable(name, 'not a zip, and not UTF-8 text')
    }
    const result = loadText(name, text)
    if (result.entries.length === 0) return unreadable(name, 'no Pokerlulu hands in it', result.warnings)
    return { ...result, files: [{ name, kind: 'text', texts: 1, hands: result.entries.length }] }
  }

  let zip: JSZip
  try {
    // Loaded on first use: most of a visit never needs it before a zip is dropped in.
    const { default: JSZipClass } = await import('jszip')
    zip = await JSZipClass.loadAsync(bytes)
  } catch {
    return unreadable(name, 'damaged zip')
  }
  const out: LoadResult = { entries: [], files: [], warnings: [] }
  let texts = 0
  for (const entry of Object.values(zip.files)) {
    const base = entry.name.split('/').pop() ?? entry.name
    // macOS adds `__MACOSX/._name` copies of every file when it zips a folder.
    if (entry.dir || !/\.txt$/i.test(base) || base.startsWith('._')) continue
    let raw: Uint8Array
    try {
      raw = await entry.async('uint8array')
    } catch {
      out.warnings.push({ code: 'fileUnreadable', file: `${name} › ${base}`, detail: 'damaged in the zip' })
      continue
    }
    let text: string
    try {
      text = utf8.decode(raw)
    } catch {
      out.warnings.push({ code: 'fileUnreadable', file: `${name} › ${base}`, detail: 'not UTF-8 text' })
      continue
    }
    texts++
    const result = loadText(base, text)
    append(out.entries, result.entries)
    append(out.warnings, result.warnings)
  }
  if (out.entries.length === 0) return unreadable(name, 'no Pokerlulu hands in it', out.warnings)
  out.files.push({ name, kind: 'zip', texts, hands: out.entries.length })
  return out
}

/** The hands in one text file. `name` becomes each hand's `source`. */
export function loadText(name: string, text: string): Omit<LoadResult, 'files'> {
  const { blocks, stray } = splitHands(text)
  const entries: HandEntry[] = []
  const warnings: ImportWarning[] = []
  if (stray > 0) warnings.push({ code: 'unknownLine', file: name, detail: `${stray} line(s) before the first hand` })
  for (const block of blocks) {
    const parsed = parseHand(block, name)
    if (parsed.id === null) warnings.push(...parsed.warnings)
    else {
      const { id, hand, excluded, warnings: own } = parsed
      entries.push({ id, text: block, source: name, hand, excluded, warnings: own })
    }
  }
  return { entries, warnings }
}

function unreadable(name: string, detail: string, warnings: ImportWarning[] = []): LoadResult {
  return {
    entries: [],
    files: [{ name, kind: 'unreadable', texts: 0, hands: 0 }],
    warnings: [{ code: 'fileUnreadable', file: name, detail }, ...warnings],
  }
}
