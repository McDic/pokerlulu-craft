// From 'vitest/config', not 'vite': the plain defineConfig does not accept `test`.
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { exporterBookmarklet } from './plugins/exporterBookmarklet.ts'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    // The exporter as a bookmarklet, for the guide's drag-to-bookmarks button.
    exporterBookmarklet(fileURLToPath(new URL('../collector/pokerlulu-export.js', import.meta.url))),
  ],
  define: {
    __APP_VERSION__: JSON.stringify(process.env.npm_package_version ?? 'dev'),
  },
  // Relative, so one build works both at <user>.github.io/<repo>/ and on a custom domain.
  base: './',
  server: {
    fs: {
      // The app offers the exporter script for copying, imported `?raw` from `../collector/`.
      // That file lives outside this Vite root, which the dev server refuses to read by default.
      allow: ['..'],
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: true,
  },
  // The equity workers are ES modules: they import the WebAssembly bindings, which locate their
  // .wasm file through import.meta.url.
  worker: {
    format: 'es',
  },
  test: {
    // i18next's language detector reads localStorage and navigator at import time.
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
  },
})
