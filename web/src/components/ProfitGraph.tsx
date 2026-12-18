import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { HeroHand } from '../analysis/heroResults'
import type { TranslationKey } from '../i18n'
import { useAllInEv } from '../equity/useAllInEv'
import { END_KEYS, buildProfitFigure } from '../visualization/profitGraph'
import type { ProfitUnit, ProfitView, StreetRow } from '../visualization/profitGraph'
import { PLOT_CONFIG } from '../visualization/plotConfig'
import Plot from './plot'
import { Segmented } from './Segmented'
import { useNarrowScreen } from './useNarrowScreen'

const VIEW_KEYS: Record<ProfitView, TranslationKey> = {
  rake: 'chart.profit.view.rake',
  showdown: 'chart.profit.view.showdown',
  ev: 'chart.profit.view.ev',
  streets: 'chart.profit.view.streets',
}

export function ProfitGraph({ heroes }: { heroes: HeroHand[] }) {
  const { t, i18n } = useTranslation()
  const [unit, setUnit] = useState<ProfitUnit>('bb')
  const [view, setView] = useState<ProfitView>('rake')
  // Worked out in the background the first time the EV view is opened, unless the all-in equity
  // chart has asked for them already: the two share one calculation.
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
      evNotes.push(t('allIn.running', { done: int.format(allIn.done), total: int.format(allIn.total) }))
    } else if (allIn.status === 'unavailable') evNotes.push(t('allIn.unavailable'))
    else if (allIn.status === 'error') evNotes.push(t('allIn.error', { message: allIn.message }))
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
            options={['rake', 'showdown', 'ev', 'streets'] as const}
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
      {figure.streets && <StreetTable rows={figure.streets} unit={unit} lang={lang} />}
    </section>
  )
}

/** The by-street view as numbers: each street's hands and result, split into wins and folds. */
function StreetTable({ rows, unit, lang }: { rows: StreetRow[]; unit: ProfitUnit; lang: string }) {
  const { t } = useTranslation()
  const int = new Intl.NumberFormat(lang)
  const digits = unit === 'bb' ? 2 : 0
  const amount = new Intl.NumberFormat(lang, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
    signDisplay: 'exceptZero',
  })
  const unitLabel = unit === 'bb' ? t('unit.bb') : t('unit.chips')
  const sum = (pick: (r: StreetRow) => number) => rows.reduce((s, r) => s + pick(r), 0)
  const cells = (others: number, othersAmount: number, folded: number, foldedAmount: number) => (
    <>
      <td>{int.format(others)}</td>
      <td>{amount.format(othersAmount)}</td>
      <td>{int.format(folded)}</td>
      <td>{amount.format(foldedAmount)}</td>
      <td>{amount.format(othersAmount + foldedAmount)}</td>
    </>
  )
  return (
    <details className="table-view">
      <summary>{t('chart.profit.table.show')}</summary>
      <div className="table-scroll">
        <table className="data-table">
          <thead>
            <tr>
              <th scope="col" rowSpan={2}>
                {t('chart.profit.table.endedOn')}
              </th>
              <th scope="colgroup" colSpan={2}>
                {t('chart.profit.table.othersFolded')}
              </th>
              <th scope="colgroup" colSpan={2}>
                {t('chart.profit.table.heroFolded')}
              </th>
              <th scope="col" rowSpan={2}>
                {t('chart.profit.table.total')} ({unitLabel})
              </th>
            </tr>
            <tr>
              <th scope="col">{t('chart.profit.table.hands')}</th>
              <th scope="col">{unitLabel}</th>
              <th scope="col">{t('chart.profit.table.hands')}</th>
              <th scope="col">{unitLabel}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(r => (
              <tr key={r.part}>
                <th scope="row">{t(END_KEYS[r.part])}</th>
                {cells(r.othersFolded.hands, r.othersFolded.amount, r.heroFolded.hands, r.heroFolded.amount)}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">{t('chart.profit.nonShowdown')}</th>
              {cells(
                sum(r => r.othersFolded.hands),
                sum(r => r.othersFolded.amount),
                sum(r => r.heroFolded.hands),
                sum(r => r.heroFolded.amount)
              )}
            </tr>
          </tfoot>
        </table>
      </div>
    </details>
  )
}
