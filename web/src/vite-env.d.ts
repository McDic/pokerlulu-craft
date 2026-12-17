/// <reference types="vite/client" />

/** The commit the app was built from (short hash), or 'unknown'; injected at build time. */
declare const __GIT_HASH__: string
/** That commit's time, in Unix seconds; 0 when unknown. */
declare const __GIT_TIMESTAMP__: number

