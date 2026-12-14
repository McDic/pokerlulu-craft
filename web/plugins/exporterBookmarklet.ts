/**
 * `virtual:exporter-bookmarklet`: the exporter script (`collector/pokerlulu-export.js`) as a
 * bookmarklet, minified when the app is built.
 *
 * A bookmarklet is a bookmark whose address is JavaScript. Clicked on pokerlulu.com, it runs the
 * exporter in that page, exactly as pasting the script into the console would, without opening
 * the console. The guide offers it as a link to drag to the bookmarks bar.
 *
 * It is built from the same file the guide shows and offers for copying, so the bookmark and the
 * readable script never differ except by minification.
 */

import { readFileSync } from 'node:fs'
import type { Plugin } from 'vite'
import { minifySync } from 'vite'

export const BOOKMARKLET_MODULE = 'virtual:exporter-bookmarklet'
const RESOLVED = '\0' + BOOKMARKLET_MODULE

/** The script as a `javascript:` URL. */
export function bookmarkletHref(source: string): string {
  const { code, errors } = minifySync('pokerlulu-export.js', source)
  if (errors.length > 0) throw new Error(`Cannot minify the exporter: ${errors.map(e => e.message).join('; ')}`)
  // Ends in `void 0`: some browsers replace the page with whatever value a bookmarklet ends on.
  // Percent-encoded, so newlines inside template strings and every `%` survive the round trip.
  return 'javascript:' + encodeURIComponent(code.trim().replace(/;$/, '') + ';void 0')
}

/** `COLLECTOR_VERSION` from the script, so the page can say which version a bookmark holds. */
export function exporterVersion(source: string): string | null {
  return /const COLLECTOR_VERSION = '([^']+)'/.exec(source)?.[1] ?? null
}

export function exporterBookmarklet(sourcePath: string): Plugin {
  return {
    name: 'exporter-bookmarklet',
    resolveId(id) {
      return id === BOOKMARKLET_MODULE ? RESOLVED : undefined
    },
    load(id) {
      if (id !== RESOLVED) return undefined
      this.addWatchFile(sourcePath)
      const source = readFileSync(sourcePath, 'utf8')
      return (
        `export const href = ${JSON.stringify(bookmarkletHref(source))}\n` +
        `export const version = ${JSON.stringify(exporterVersion(source))}\n`
      )
    },
  }
}
