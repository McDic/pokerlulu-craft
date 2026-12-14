/**
 * What went wrong, or looked wrong, while importing.
 *
 * Import never throws on bad data: it keeps everything it could read and says what it could not.
 * Several codes are *consistency checks* rather than failures — `stackMismatch` means a hand's
 * settled chips do not add up to the stacks Pokerlulu recorded, which is the signal that the
 * converter misread something. They are surfaced, not hidden, because a quietly wrong number is
 * the one failure this tool exists to avoid.
 */

import type { TranslationKey } from '../i18n'

export type WarningCode =
  | 'fileUnreadable'
  | 'exportIncomplete'
  | 'collectorFailures'
  | 'dayUnreadable'
  | 'logUnreadable'
  | 'heroNotFound'
  | 'unknownCommand'
  | 'unknownAction'
  | 'stackMismatch'
  | 'unloggedPayout'
  | 'negativeRake'
  | 'reportedMismatch'

export interface ImportWarning {
  code: WarningCode
  file?: string
  handId?: string
  detail?: string
}

export const WARNING_KEYS: Record<WarningCode, TranslationKey> = {
  fileUnreadable: 'warning.fileUnreadable',
  exportIncomplete: 'warning.exportIncomplete',
  collectorFailures: 'warning.collectorFailures',
  dayUnreadable: 'warning.dayUnreadable',
  logUnreadable: 'warning.logUnreadable',
  heroNotFound: 'warning.heroNotFound',
  unknownCommand: 'warning.unknownCommand',
  unknownAction: 'warning.unknownAction',
  stackMismatch: 'warning.stackMismatch',
  unloggedPayout: 'warning.unloggedPayout',
  negativeRake: 'warning.negativeRake',
  reportedMismatch: 'warning.reportedMismatch',
}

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
