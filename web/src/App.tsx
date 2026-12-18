import { lazy, Suspense, useCallback, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import './App.css'
import { headline, heroHands } from './analysis/heroResults'
import { ErrorBoundary } from './components/ErrorBoundary'
import { FileLoader } from './components/FileLoader'
import { Header } from './components/Header'
import { HeadlineStats } from './components/HeadlineStats'
import { ImportReport } from './components/ImportReport'
import { buildDataset, mergeEntries, unidentifiedHands } from './importer/dataset'
import type { FileReport, HandEntry } from './importer/loadFiles'
import { loadFiles } from './importer/loadFiles'
import type { ImportWarning } from './importer/warnings'

// Plotly is most of the bundle; load it only once there is something to draw.
const ProfitGraph = lazy(() =>
  import('./components/ProfitGraph').then(m => ({ default: m.ProfitGraph }))
)
const Breakdowns = lazy(() => import('./components/Breakdowns').then(m => ({ default: m.Breakdowns })))
const Preflop = lazy(() => import('./components/Preflop').then(m => ({ default: m.Preflop })))
const Postflop = lazy(() => import('./components/Postflop').then(m => ({ default: m.Postflop })))
const AllInEquity = lazy(() => import('./components/AllInEquity').then(m => ({ default: m.AllInEquity })))

const NO_ENTRIES: ReadonlyMap<string, HandEntry> = new Map()

/** `prev` plus the items of `next` it does not already hold, compared by content. */
function addNew<T>(prev: readonly T[], next: readonly T[]): T[] {
  const seen = new Set(prev.map(x => JSON.stringify(x)))
  const out = [...prev]
  for (const item of next) {
    const key = JSON.stringify(item)
    if (seen.has(key)) continue
    seen.add(key)
    out.push(item)
  }
  return out
}

function App() {
  const { t } = useTranslation()
  // Every hand read so far, by id. Everything shown is worked out from it.
  const [entries, setEntries] = useState(NO_ENTRIES)
  const [files, setFiles] = useState<FileReport[]>([])
  const [fileWarnings, setFileWarnings] = useState<ImportWarning[]>([])
  const [lastImport, setLastImport] = useState<{ added: number; duplicates: number } | null>(null)
  const [busy, setBusy] = useState(false)

  const onFiles = useCallback(
    async (list: File[]) => {
      setBusy(true)
      try {
        const result = await loadFiles(list)
        const merged = mergeEntries(entries, result.entries)
        setEntries(merged.entries)
        // Hands are merged by id; a file dropped again must not list itself or its warnings twice.
        setFiles(prev => addNew(prev, result.files))
        setFileWarnings(prev => addNew(prev, result.warnings))
        setLastImport({ added: merged.added, duplicates: merged.duplicates })
      } finally {
        setBusy(false)
      }
    },
    [entries]
  )

  const onClear = useCallback(() => {
    setEntries(NO_ENTRIES)
    setFiles([])
    setFileWarnings([])
    setLastImport(null)
  }, [])

  const data = useMemo(() => buildDataset(entries.values()), [entries])
  // Hands left out, including those whose first line was unreadable, which have no entry.
  const excluded = useMemo(
    () => ({ ...data.excluded, failedChecks: data.excluded.failedChecks + unidentifiedHands(fileWarnings) }),
    [data.excluded, fileWarnings]
  )
  const warnings = useMemo(() => [...fileWarnings, ...data.warnings], [fileWarnings, data.warnings])
  const heroes = useMemo(() => heroHands(data.hands), [data.hands])
  const stats = useMemo(() => headline(heroes), [heroes])

  return (
    <div className="app">
      <Header />
      <FileLoader
        onFiles={onFiles}
        busy={busy}
        hands={data.hands.length}
        lastImport={lastImport}
        onClear={onClear}
      />
      <ImportReport files={files} warnings={warnings} excluded={excluded} heroes={data.heroes} />

      {heroes.length > 0 && (
        <ErrorBoundary labelKey="errorBoundary.label.results" resetKeys={[heroes]}>
          <HeadlineStats stats={stats} leftOut={excluded.failedChecks} />
          <Suspense fallback={<p className="panel note">{t('chart.loading')}</p>}>
            <ProfitGraph heroes={heroes} />
            <Breakdowns heroes={heroes} />
            <Preflop heroes={heroes} />
            <Postflop heroes={heroes} />
            <AllInEquity heroes={heroes} />
          </Suspense>
        </ErrorBoundary>
      )}

      <footer className="footer">{t('footer.privacy')}</footer>
    </div>
  )
}

export default App
