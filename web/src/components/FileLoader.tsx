/**
 * Drop zone for Pokerlulu's hand history downloads.
 *
 * Loading is additive: each drop is added to what is already loaded, and a hand that arrives
 * twice (zips that overlap in time) is counted once. Nothing is stored between visits, so the
 * zips themselves are the archive; the note under the drop zone says so until something is loaded.
 */

import { useCallback, useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'

interface FileLoaderProps {
  onFiles: (files: File[]) => void
  busy: boolean
  /** Hands loaded that count, after duplicates and left-out hands. */
  hands: number
  /** What the last drop added, and how many of its hands were already loaded. */
  lastImport: { added: number; duplicates: number } | null
  onClear: () => void
}

export function FileLoader({ onFiles, busy, hands, lastImport, onClear }: FileLoaderProps) {
  const { t, i18n } = useTranslation()
  const int = new Intl.NumberFormat(i18n.resolvedLanguage ?? 'en')
  const [dragOver, setDragOver] = useState(false)

  const take = useCallback(
    (list: FileList | null) => {
      if (!busy && list && list.length > 0) onFiles(Array.from(list))
    },
    [busy, onFiles]
  )

  return (
    <section className="panel loader">
      <div
        className={`upload-zone ${dragOver ? 'drag-over' : ''} ${busy ? 'loading' : ''}`}
        onDrop={e => {
          e.preventDefault()
          setDragOver(false)
          take(e.dataTransfer.files)
        }}
        onDragOver={e => {
          e.preventDefault()
          setDragOver(true)
        }}
        onDragLeave={() => setDragOver(false)}
      >
        {busy ? (
          <p className="upload-primary">{t('loader.loading')}</p>
        ) : (
          <>
            <p className="upload-primary">{t('loader.dragDrop')}</p>
            <p className="upload-secondary">{t('loader.supports')}</p>
            <input
              type="file"
              multiple
              accept=".zip,.txt,application/zip,text/plain"
              id="file-input"
              onChange={e => {
                take(e.target.files)
                e.target.value = ''
              }}
            />
            <label htmlFor="file-input" className="file-button">
              {t('loader.choose')}
            </label>
          </>
        )}
      </div>
      {hands === 0 && !lastImport && <p className="note">{t('loader.keepZips')}</p>}

      {lastImport && (
        <div className="stats-bar">
          <span className="stat">
            <Trans i18nKey="loader.loaded" values={{ hands: int.format(hands) }} components={{ b: <strong /> }} />
          </span>
          <span className="stat muted">
            {t('loader.lastImport', {
              added: int.format(lastImport.added),
              duplicates: int.format(lastImport.duplicates),
            })}
          </span>
          <span className="spacer" />
          {/* Disabled mid-load: the load would put back what Clear removed. */}
          <button type="button" onClick={onClear} disabled={busy}>
            {t('loader.clear')}
          </button>
        </div>
      )}
    </section>
  )
}
