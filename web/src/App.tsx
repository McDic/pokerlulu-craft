import { lazy, Suspense, useCallback, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import './App.css'
import { archiveFileName, encodeArchive } from './archive/archive'
import type { RawStore } from './archive/rawStore'
import { EMPTY_STORE, mergeStores } from './archive/rawStore'
import { buildTimeline, headline, heroHands } from './analysis/heroResults'
import { ErrorBoundary } from './components/ErrorBoundary'
import { ExporterGuide } from './components/ExporterGuide'
import { FileLoader } from './components/FileLoader'
import { Header } from './components/Header'
import { HeadlineStats } from './components/HeadlineStats'
import { ImportReport } from './components/ImportReport'
import { downloadBlob } from './components/download'
import { convertStore } from './importer/convertStore'
import type { FileReport } from './importer/importFiles'
import { loadFiles } from './importer/importFiles'
import type { ImportWarning } from './importer/warnings'

// Plotly is most of the bundle; load it only once there is something to draw.
const ProfitGraph = lazy(() =>
  import('./components/ProfitGraph').then(m => ({ default: m.ProfitGraph }))
)
const Breakdowns = lazy(() => import('./components/Breakdowns').then(m => ({ default: m.Breakdowns })))
const Preflop = lazy(() => import('./components/Preflop').then(m => ({ default: m.Preflop })))

function App() {
  const { t } = useTranslation()
  // Pokerlulu's data as loaded. Everything shown is rebuilt from it; it is also what gets saved.
  const [store, setStore] = useState<RawStore>(EMPTY_STORE)
  const [files, setFiles] = useState<FileReport[]>([])
  const [fileWarnings, setFileWarnings] = useState<ImportWarning[]>([])
  const [lastImport, setLastImport] = useState<{ hands: number; logs: number } | null>(null)
  const [busy, setBusy] = useState(false)

  const onFiles = useCallback(
    async (list: File[]) => {
      setBusy(true)
      try {
        const result = await loadFiles(list)
        const merged = mergeStores(store, result.store)
        setStore(merged.store)
        setFiles(prev => [...prev, ...result.files])
        setFileWarnings(prev => [...prev, ...result.warnings])
        setLastImport({ hands: merged.newHands, logs: merged.newLogs })
      } finally {
        setBusy(false)
      }
    },
    [store]
  )

  const onSave = useCallback(async () => {
    setBusy(true)
    try {
      downloadBlob(await encodeArchive(store), archiveFileName(store))
    } catch (error) {
      console.error('[Pokerlulu Craft] saving the archive failed', error)
      window.alert(t('loader.saveFailed'))
    } finally {
      setBusy(false)
    }
  }, [store, t])

  const onClear = useCallback(() => {
    setStore(EMPTY_STORE)
    setFiles([])
    setFileWarnings([])
    setLastImport(null)
  }, [])

  const data = useMemo(() => convertStore(store), [store])
  const warnings = useMemo(() => [...fileWarnings, ...data.warnings], [fileWarnings, data.warnings])
  const heroes = useMemo(() => heroHands(data.hands), [data.hands])
  const timeline = useMemo(() => buildTimeline(heroes, data.reported), [heroes, data.reported])
  const stats = useMemo(() => headline(timeline), [timeline])
  const loaded = data.hands.length > 0 || data.reported.length > 0

  return (
    <div className="app">
      <Header />
      <ExporterGuide open={!loaded} />
      <FileLoader
        onFiles={onFiles}
        busy={busy}
        rebuilt={data.hands.length}
        total={timeline.length}
        lastImport={lastImport}
        onSave={onSave}
        onClear={onClear}
      />
      <ImportReport files={files} warnings={warnings} />

      {timeline.length > 0 ? (
        <ErrorBoundary labelKey="errorBoundary.label.results" resetKeys={[timeline]}>
          {data.hands.length > 0 && heroes.length === 0 && (
            <p className="panel note">{t('results.noHero')}</p>
          )}
          <HeadlineStats stats={stats} />
          <Suspense fallback={<p className="panel note">{t('chart.loading')}</p>}>
            <ProfitGraph timeline={timeline} />
            {heroes.length > 0 && <Breakdowns heroes={heroes} />}
            {heroes.length > 0 && <Preflop heroes={heroes} />}
          </Suspense>
        </ErrorBoundary>
      ) : (
        loaded && <p className="panel note">{t('results.noHero')}</p>
      )}

      <footer className="footer">{t('footer.privacy')}</footer>
    </div>
  )
}

export default App
