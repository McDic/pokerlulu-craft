/**
 * Results by position, stake, pot size, day, hour, hand class, pot type or flop position: a grouped
 * bar chart and, beneath it, the same numbers as a table — every value in the chart is readable
 * without hovering.
 */

import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Dimension, Measure } from '../analysis/breakdowns'
import { breakdown, DEFAULT_MEASURE, DIMENSIONS, interval95, measured } from '../analysis/breakdowns'
import type { HeroHand } from '../analysis/heroResults'
import type { TranslationKey } from '../i18n'
import { buildBreakdownFigure, groupLabel, MIN_HANDS_FOR_SCALE } from '../visualization/breakdownChart'
import { PLOT_CONFIG } from '../visualization/plotConfig'
import Plot from './plot'
import { Segmented } from './Segmented'

const DIMENSION_KEYS: Record<Dimension, TranslationKey> = {
  position: 'breakdown.dimension.position',
  stake: 'breakdown.dimension.stake',
  potSize: 'breakdown.dimension.potSize',
  day: 'breakdown.dimension.day',
  hour: 'breakdown.dimension.hour',
  handClass: 'breakdown.dimension.handClass',
  potType: 'breakdown.dimension.potType',
  flopPosition: 'breakdown.dimension.flopPosition',
}

/** A second caption line for the dimensions that need one. */
const NOTE_KEYS: Partial<Record<Dimension, TranslationKey>> = {
  potSize: 'breakdown.note.potSize',
  day: 'breakdown.note.time',
  hour: 'breakdown.note.time',
  handClass: 'breakdown.note.handClass',
  potType: 'breakdown.note.potType',
  flopPosition: 'breakdown.note.flopPosition',
}

export function Breakdowns({ heroes }: { heroes: HeroHand[] }) {
  const { t, i18n } = useTranslation()
  const lang = i18n.resolvedLanguage ?? 'en'
  const [dimension, setDimension] = useState<Dimension>('position')
  const [measure, setMeasure] = useState<Measure>(DEFAULT_MEASURE.position)
  // Each dimension opens in its natural measure; the toggle still switches it.
  const choose = (d: Dimension) => {
    setDimension(d)
    setMeasure(DEFAULT_MEASURE[d])
  }

  const groups = useMemo(() => breakdown(heroes, dimension), [heroes, dimension])
  const figure = useMemo(
    () => buildBreakdownFigure(groups, dimension, measure, t, lang),
    [groups, dimension, measure, t, lang]
  )

  const int = new Intl.NumberFormat(lang)
  const signed = new Intl.NumberFormat(lang, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
    signDisplay: 'exceptZero',
  })
  const dec = new Intl.NumberFormat(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 })
  const note = NOTE_KEYS[dimension]

  return (
    <section className="panel">
      <div className="panel-head">
        <h2>{t('breakdown.title')}</h2>
        <div className="controls">
          <Segmented
            label={t('breakdown.by')}
            options={DIMENSIONS}
            value={dimension}
            onChange={choose}
            name={d => t(DIMENSION_KEYS[d])}
          />
          <Segmented
            label={t('breakdown.measure')}
            options={['bb100', 'totalBb'] as const}
            value={measure}
            onChange={setMeasure}
            name={m => (m === 'bb100' ? t('breakdown.unit.bb100') : t('breakdown.unit.totalBb'))}
          />
        </div>
      </div>
      <p className="chart-caption">{t('breakdown.caption')}</p>
      {note && <p className="chart-caption">{t(note)}</p>}
      {figure.clipped && (
        <p className="chart-caption">{t('breakdown.note.clipped', { hands: MIN_HANDS_FOR_SCALE })}</p>
      )}
      <details className="table-view rake-rule">
        <summary>{t('breakdown.rake.title')}</summary>
        <p className="chart-caption">{t('breakdown.rake.rule')}</p>
        <p className="chart-caption">{t('breakdown.rake.source')}</p>
      </details>
      <Plot
        data={figure.traces}
        layout={figure.layout}
        config={PLOT_CONFIG}
        useResizeHandler
        style={{ width: '100%', height: '420px' }}
      />
      <details className="table-view">
        <summary>{t('breakdown.table.show')}</summary>
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">{t(DIMENSION_KEYS[dimension])}</th>
                <th scope="col">{t('breakdown.table.hands')}</th>
                <th scope="col">{t('breakdown.table.bb100')}</th>
                <th scope="col">{t('breakdown.table.interval')}</th>
                <th scope="col">{t('breakdown.table.rake100')}</th>
                <th scope="col">{t('breakdown.table.before100')}</th>
                <th scope="col">{t('breakdown.table.netBb')}</th>
                <th scope="col">{t('breakdown.table.rakeBb')}</th>
              </tr>
            </thead>
            <tbody>
              {groups.map(g => {
                const won = measured(g, 'bb100')
                const rake = measured(g, 'bb100', true)
                // An empty hour or day is a gap on the chart's axis, not a row.
                if (won === null || rake === null) return null
                const half = interval95(g, 'bb100')
                return (
                  <tr key={g.key}>
                    <th scope="row">{groupLabel(dimension, g.key, t, lang)}</th>
                    <td>{int.format(g.hands)}</td>
                    <td>{signed.format(won)}</td>
                    <td>{half === null ? '—' : `${signed.format(won - half)} … ${signed.format(won + half)}`}</td>
                    <td>{dec.format(rake)}</td>
                    <td>{signed.format(won + rake)}</td>
                    <td>{signed.format(g.netBb)}</td>
                    <td>{dec.format(g.rakeBb)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  )
}
