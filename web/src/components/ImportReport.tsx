/**
 * What was imported, what was left out on purpose, and what looked wrong while importing it.
 *
 * Collapsed unless something needs attention. The consistency checks (pot, payout and summary
 * mismatches) are listed with the hands they fired on, because those are the hands to look at when
 * a number does not match what Pokerlulu shows.
 */

import { useTranslation } from 'react-i18next'
import type { TranslationKey } from '../i18n'
import type { HeroName } from '../importer/dataset'
import type { Exclusion } from '../importer/handText'
import type { FileKind, FileReport } from '../importer/loadFiles'
import type { ImportWarning } from '../importer/warnings'
import { groupWarnings, WARNING_KEYS } from '../importer/warnings'

const KIND_KEYS: Record<FileKind, TranslationKey> = {
  zip: 'report.kind.zip',
  text: 'report.kind.text',
  unreadable: 'report.kind.unreadable',
}

const EXCLUSION_KEYS: Record<Exclusion, TranslationKey> = {
  twoMaxTable: 'report.excluded.twoMaxTable',
  otherGame: 'report.excluded.otherGame',
}

interface ImportReportProps {
  files: FileReport[]
  warnings: ImportWarning[]
  excluded: Record<Exclusion, number>
  heroes: HeroName[]
}

export function ImportReport({ files, warnings, excluded, heroes }: ImportReportProps) {
  const { t, i18n } = useTranslation()
  const int = new Intl.NumberFormat(i18n.resolvedLanguage ?? 'en')
  if (files.length === 0) return null
  const groups = groupWarnings(warnings)
  const left = (Object.keys(excluded) as Exclusion[]).filter(k => excluded[k] > 0)

  return (
    <details className="panel report" open={groups.length > 0}>
      <summary>
        {t('report.title')}
        {groups.length > 0 && (
          <span className="badge warn">{t('report.warningCount', { count: warnings.length })}</span>
        )}
      </summary>
      <ul className="file-list">
        {files.map((f, i) => (
          <li key={i}>
            <code>{f.name}</code> — {t(KIND_KEYS[f.kind])}
            {f.kind !== 'unreadable' &&
              `, ${t('report.hands', { files: int.format(f.texts), hands: int.format(f.hands) })}`}
          </li>
        ))}
      </ul>
      {heroes.length > 0 && (
        <p className="note">
          {t('report.heroes', {
            names: heroes.map(h => t('report.hero', { name: h.name, hands: int.format(h.hands) })).join(', '),
          })}
        </p>
      )}
      {left.map(k => (
        <p key={k} className="note">
          {t(EXCLUSION_KEYS[k], { hands: int.format(excluded[k]) })}
        </p>
      ))}
      {groups.length === 0 ? (
        <p className="note">{t('report.noWarnings')}</p>
      ) : (
        <ul className="warning-list">
          {groups.map(g => (
            <li key={g.code}>
              <strong>{t(WARNING_KEYS[g.code])}</strong> <span className="badge">{g.count}</span>
              <ul className="examples">
                {g.examples.map((ex, i) => (
                  <li key={i}>
                    <code>{ex}</code>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </details>
  )
}
