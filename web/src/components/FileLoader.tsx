/**
 * Drop zone for exports and archives, plus the archive actions.
 *
 * Loading is additive: each drop is merged into what is already loaded, so a fresh export can be
 * dropped on top of last month's archive and saved back as one file.
 */

import { useCallback, useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'

interface FileLoaderProps {
  onFiles: (files: File[]) => void
  busy: boolean
  /** Hands with a full action log. */
  rebuilt: number
  /** Every known hand, with or without a log. */
  total: number
  /** New hands and new hand logs the last load brought in. */
  lastImport: { hands: number; logs: number } | null
  onSave: () => void | Promise<void>
  onClear: () => void
}

export function FileLoader({ onFiles, busy, rebuilt, total, lastImport, onSave, onClear }: FileLoaderProps) {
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
              accept=".json,.gz,application/json,application/gzip"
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

      {total > 0 && (
        <div className="stats-bar">
          <span className="stat">
            <Trans
              i18nKey="loader.loaded"
              values={{ rebuilt: int.format(rebuilt), total: int.format(total) }}
              components={{ b: <strong /> }}
            />
          </span>
          {lastImport && (
            <span className="stat muted">
              {t('loader.lastImport', { hands: int.format(lastImport.hands), logs: int.format(lastImport.logs) })}
            </span>
          )}
          <span className="spacer" />
          <button
            type="button"
            className="primary"
            onClick={() => void onSave()}
            disabled={busy}
            title={t('loader.saveTooltip')}
          >
            {t('loader.save')}
          </button>
          <button type="button" onClick={onClear}>
            {t('loader.clear')}
          </button>
        </div>
      )}
    </section>
  )
}
