/**
 * What was imported, and what looked wrong while importing it.
 *
 * Collapsed unless something needs attention. The consistency checks (stack mismatch, negative
 * rake) are listed with the hands they fired on, because those are the hands to look at when a
 * number in the headline does not match what Pokerlulu shows.
 */

import { useTranslation } from 'react-i18next'
import type { TranslationKey } from '../i18n'
import type { FileKind, FileReport } from '../importer/importFiles'
import type { ImportWarning } from '../importer/warnings'
import { groupWarnings, WARNING_KEYS } from '../importer/warnings'

const KIND_KEYS: Record<FileKind, TranslationKey> = {
  export: 'report.kind.export',
  archive: 'report.kind.archive',
  unreadable: 'report.kind.unreadable',
}

export function ImportReport({ files, warnings }: { files: FileReport[]; warnings: ImportWarning[] }) {
  const { t, i18n } = useTranslation()
  const int = new Intl.NumberFormat(i18n.resolvedLanguage ?? 'en')
  if (files.length === 0) return null
  const groups = groupWarnings(warnings)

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
            <code>{f.name}</code> — {t(KIND_KEYS[f.kind])}, {t('report.hands', { hands: int.format(f.hands), reported: int.format(f.reported) })}
          </li>
        ))}
      </ul>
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
