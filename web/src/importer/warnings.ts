/**
 * What went wrong, or looked wrong, while importing.
 *
 * Import never throws on bad data: it keeps everything it could read and says what it could not.
 * Several codes are *consistency checks* rather than failures. `potMismatch` means the chips the
 * hand's actions put in do not add up to the pot its summary states, which is the signal that the
 * parser misread something. A hand that fails one is left out of every number and listed in the
 * import report, never hidden, because a quietly wrong number is the one failure this tool exists
 * to avoid.
 */

import type { TranslationKey } from '../i18n'

export type WarningCode =
  | 'fileUnreadable'
  | 'handUnreadable'
  | 'heroNotFound'
  | 'unknownLine'
  | 'otherGame'
  | 'actionMismatch'
  | 'potMismatch'
  | 'payoutMismatch'
  | 'summaryMismatch'
  | 'unloggedPayout'
  | 'duplicateMismatch'
  | 'multipleHeroes'

export interface ImportWarning {
  code: WarningCode
  file?: string
  handId?: string
  detail?: string
}

export const WARNING_KEYS: Record<WarningCode, TranslationKey> = {
  fileUnreadable: 'warning.fileUnreadable',
  handUnreadable: 'warning.handUnreadable',
  heroNotFound: 'warning.heroNotFound',
  unknownLine: 'warning.unknownLine',
  otherGame: 'warning.otherGame',
  actionMismatch: 'warning.actionMismatch',
  potMismatch: 'warning.potMismatch',
  payoutMismatch: 'warning.payoutMismatch',
  summaryMismatch: 'warning.summaryMismatch',
  unloggedPayout: 'warning.unloggedPayout',
  duplicateMismatch: 'warning.duplicateMismatch',
  multipleHeroes: 'warning.multipleHeroes',
}

/**
 * Codes that mean the parser misread a hand, or the text is not to be trusted. A hand with any of
 * them is left out of every number (see importer/dataset.ts); the real-data test fails on any.
 * `unloggedPayout` is not one: it is a known gap in the text, filled exactly.
 */
export const CONSISTENCY_CODES: readonly WarningCode[] = [
  'handUnreadable',
  'heroNotFound',
  'unknownLine',
  'actionMismatch',
  'potMismatch',
  'payoutMismatch',
  'summaryMismatch',
  'duplicateMismatch',
]

export interface WarningGroup {
  code: WarningCode
  count: number
  /** A few instances, for a reader to look up. */
  examples: string[]
}

const MAX_EXAMPLES = 5

export function groupWarnings(warnings: readonly ImportWarning[]): WarningGroup[] {
  const groups = new Map<WarningCode, WarningGroup>()
  for (const w of warnings) {
    let g = groups.get(w.code)
    if (!g) {
      g = { code: w.code, count: 0, examples: [] }
      groups.set(w.code, g)
    }
    g.count++
    if (g.examples.length < MAX_EXAMPLES) {
      g.examples.push([w.file, w.handId && `#${w.handId}`, w.detail].filter(Boolean).join(' · '))
    }
  }
  return [...groups.values()]
}
