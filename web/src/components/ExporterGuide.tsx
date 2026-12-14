/**
 * How to get data out of Pokerlulu: the exporter, as a bookmark to drag to the bookmarks bar, or
 * as a script to paste into the console.
 *
 * Both are the repository's `collector/pokerlulu-export.js`. The script is imported as text, so
 * what the page offers is byte-for-byte the file a reader can audit on GitHub; the bookmark is
 * that file minified at build time (plugins/exporterBookmarklet.ts). The script is shown in full on
 * request: people are being asked to run it in a logged-in session, and should be able to read it
 * first.
 */

import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import exporterSource from '../../../collector/pokerlulu-export.js?raw'
import { href as bookmarkletHref, version as exporterVersion } from 'virtual:exporter-bookmarklet'
import { downloadText } from './download'

/**
 * React refuses `javascript:` URLs in `href` (it swaps in one that throws), so the bookmarklet's
 * address is set on the element directly.
 */
function setBookmarkletHref(link: HTMLAnchorElement | null) {
  link?.setAttribute('href', bookmarkletHref)
}

export function ExporterGuide({ open }: { open: boolean }) {
  const { t } = useTranslation()
  const [copied, setCopied] = useState(false)
  const [clicked, setClicked] = useState(false)

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(exporterSource)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // Clipboard access can be refused (permissions, insecure context); the download still works.
      setCopied(false)
    }
  }

  return (
    <details className="panel guide" open={open}>
      <summary>{t('guide.title')}</summary>
      <ol>
        <li>{t('guide.step.login')}</li>
        <li>{t('guide.step.bookmark')}</li>
        <li>{t('guide.step.run')}</li>
        <li>{t('guide.step.load')}</li>
      </ol>
      <div className="button-row">
        <a
          ref={setBookmarkletHref}
          className="bookmarklet"
          // Clicked here it would only say "run this on pokerlulu.com"; say how to use it instead.
          onClick={e => {
            e.preventDefault()
            setClicked(true)
          }}
        >
          {t('guide.bookmarklet')}
        </a>
      </div>
      {clicked && <p className="note warn" role="status">{t('guide.bookmarklet.drag')}</p>}
      <p className="note">{t('guide.bookmarklet.version', { version: exporterVersion ?? '?' })}</p>

      <details className="source">
        <summary>{t('guide.console.title')}</summary>
        <ol>
          <li>{t('guide.step.console')}</li>
          <li>{t('guide.step.paste')}</li>
        </ol>
        <div className="button-row">
          <button type="button" onClick={copy}>
            {copied ? t('guide.copied') : t('guide.copy')}
          </button>
          <button
            type="button"
            onClick={() => downloadText(exporterSource, 'pokerlulu-export.js', 'text/javascript')}
          >
            {t('guide.download')}
          </button>
        </div>
      </details>

      <p className="note">{t('guide.retention')}</p>
      <p className="note">{t('guide.privacy')}</p>
      <details className="source">
        <summary>{t('guide.viewSource')}</summary>
        <pre>{exporterSource}</pre>
      </details>
    </details>
  )
}
