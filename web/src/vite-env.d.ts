/// <reference types="vite/client" />

/** `version` from package.json, injected at build time. */
declare const __APP_VERSION__: string

/** The exporter script as a bookmarklet, minified at build time (see plugins/exporterBookmarklet.ts). */
declare module 'virtual:exporter-bookmarklet' {
  /** A `javascript:` URL that runs the exporter in the page it is clicked on. */
  export const href: string
  /** The exporter's `COLLECTOR_VERSION`. */
  export const version: string | null
}
