/// <reference types="vite/client" />

/** The commit the app was built from (short hash), or 'unknown'; injected at build time. */
declare const __GIT_HASH__: string
/** That commit's time, in Unix seconds; 0 when unknown. */
declare const __GIT_TIMESTAMP__: number

/** The exporter script as a bookmarklet, minified at build time (see plugins/exporterBookmarklet.ts). */
declare module 'virtual:exporter-bookmarklet' {
  /** A `javascript:` URL that runs the exporter in the page it is clicked on. */
  export const href: string
  /** The exporter's `COLLECTOR_VERSION`. */
  export const version: string | null
}
