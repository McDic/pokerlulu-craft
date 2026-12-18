import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { HeroHand } from '../analysis/heroResults'
import type { TranslationKey } from '../i18n'
import { useAllInEv } from '../equity/useAllInEv'
import { buildProfitFigure } from '../visualization/profitGraph'
import type { ProfitUnit, ProfitView } from '../visualization/profitGraph'
import { PLOT_CONFIG } from '../visualization/plotConfig'
import Plot from './plot'
import { Segmented } from './Segmented'
import { useNarrowScreen } from './useNarrowScreen'

const VIEW_KEYS: Record<ProfitView, TranslationKey> = {
  rake: 'chart.profit.view.rake',
  showdown: 'chart.profit.view.showdown',
  ev: 'chart.profit.view.ev',
}

export function ProfitGraph({ heroes }: { heroes: HeroHand[] }) {
  const { t, i18n } = useTranslation()
  const [unit, setUnit] = useState<ProfitUnit>('bb')
  const [view, setView] = useState<ProfitView>('rake')
  // Worked out in the background the first time the EV view is opened.
  const allIn = useAllInEv(heroes, view === 'ev')
  const evResults = allIn.status === 'done' ? allIn.results : null
  // The language is a dependency on purpose: every label in the figure is translated.
  const lang = i18n.resolvedLanguage ?? 'en'
  const narrow = useNarrowScreen()
  const figure = useMemo(
    () => buildProfitFigure(heroes, unit, t, view, evResults, lang, narrow),
    [heroes, unit, view, evResults, t, lang, narrow]
  )
  const signed = new Intl.NumberFormat(lang, { maximumFractionDigits: 1, signDisplay: 'exceptZero' })
  const int = new Intl.NumberFormat(lang)

  /** What the EV view says about itself: progress, the summary, or why there is nothing. */
  const evNotes: string[] = []
  if (view === 'ev') {
    const total = allIn.found.spots.length
    if (total === 0) evNotes.push(t('chart.profit.evNone'))
    else if (allIn.status === 'running') {
      evNotes.push(t('chart.profit.evRunning', { done: int.format(allIn.done), total: int.format(allIn.total) }))
    } else if (allIn.status === 'unavailable') evNotes.push(t('chart.profit.evUnavailable'))
    else if (allIn.status === 'error') evNotes.push(t('chart.profit.evError', { message: allIn.message }))
    else if (allIn.status === 'done') {
      let actual = 0
      let expected = 0
      for (const { hand, net } of heroes) {
        const result = allIn.results.get(hand.id)
        if (!result || hand.bb <= 0) continue
        actual += net / hand.bb
        expected += result.ev / hand.bb
      }
      evNotes.push(
        t('chart.profit.evSummary', {
          hands: int.format(total),
          actual: signed.format(actual),
          ev: signed.format(expected),
          luck: signed.format(actual - expected),
        })
      )
    }
    if (allIn.found.unknown > 0) evNotes.push(t('chart.profit.evUnknown', { count: allIn.found.unknown }))
  }

  return (
    <section className="panel">
      <div className="panel-head">
        <h2>{t('chart.profit.title')}</h2>
        <div className="controls">
          <Segmented
            label={t('chart.profit.view')}
            options={['rake', 'showdown', 'ev'] as const}
            value={view}
            onChange={setView}
            name={v => t(VIEW_KEYS[v])}
          />
          <Segmented
            label={t('chart.profit.unit')}
            options={['bb', 'chips'] as const}
            value={unit}
            onChange={setUnit}
            name={u => (u === 'bb' ? t('unit.bb') : t('unit.chips'))}
          />
        </div>
      </div>
      {figure.caption.map((line, i) => (
        <p key={i} className="chart-caption">
          {line}
        </p>
      ))}
      {evNotes.map((line, i) => (
        <p key={`ev${i}`} className="chart-caption ev-note" role="status">
          {line}
        </p>
      ))}
      <Plot
        data={figure.traces}
        layout={figure.layout}
        config={PLOT_CONFIG}
        useResizeHandler
        style={{ width: '100%', height: '480px' }}
      />
    </section>
  )
}
