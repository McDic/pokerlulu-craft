/**
 * Preflop: the usual tracker statistics by position, then the 13×13 grid of how each starting
 * hand was played, one grid per position side by side. All are frequencies. The table-size
 * filter at the top applies to everything.
 */

import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { HeroHand } from '../analysis/heroResults'
import type { PreflopCounts } from '../analysis/preflop'
import { countByCell, countByPosition, countRecords, preflopRecords, rate } from '../analysis/preflop'
import { cellLabel } from '../analysis/startingHands'
import type { GridMeasure } from '../visualization/rangeGrid'
import { buildRangeFigure, cellCount, chancesKey, GRID_MEASURE_KEYS, GRID_MEASURES } from '../visualization/rangeGrid'
import { SEQUENTIAL } from '../visualization/palette'
import { PLOT_CONFIG } from '../visualization/plotConfig'
import Plot from './plot'
import { Segmented } from './Segmented'

/** The grid neither zooms nor pans, so the modebar would only cover the cells. */
const GRID_CONFIG = { ...PLOT_CONFIG, displayModeBar: false }

/** Players dealt in, as a string for the control; `all` mixes every table size. */
type TableSize = string

/** The colours of 0% to 100%, as every grid paints them. */
const SCALE_GRADIENT = `linear-gradient(to right, ${SEQUENTIAL.map(([at, colour]) => `${colour} ${at * 100}%`).join(', ')})`

export function Preflop({ heroes }: { heroes: HeroHand[] }) {
  const { t, i18n } = useTranslation()
  const lang = i18n.resolvedLanguage ?? 'en'
  const int = new Intl.NumberFormat(lang)
  const pct = new Intl.NumberFormat(lang, { style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1 })

  const records = useMemo(() => preflopRecords(heroes.map(h => h.hand)), [heroes])
  const sizes = useMemo(
    () => [...new Set(records.map(r => r.players))].sort((a, b) => b - a).map(String),
    [records]
  )
  const [size, setSize] = useState<TableSize>('all')
  // A choice that no longer exists (another file loaded) falls back to every table.
  const tableSize = sizes.includes(size) ? size : 'all'
  const filtered = useMemo(
    () => (tableSize === 'all' ? records : records.filter(r => String(r.players) === tableSize)),
    [records, tableSize]
  )
  const rows = useMemo(() => countByPosition(filtered), [filtered])
  const total = useMemo(() => countRecords(filtered), [filtered])

  const [measure, setMeasure] = useState<GridMeasure>('vpip')
  /** One grid per position, in table order: the position's counts, for its summary, and its cells. */
  const grids = useMemo(
    () =>
      rows.map(({ position, counts }) => ({
        position,
        counts,
        cells: countByCell(filtered.filter(r => r.position === position)),
      })),
    [rows, filtered]
  )
  /**
   * Per grid: how often the hero did it from there, and the figure, or null where there was no
   * chance at all, so the grid, its summary and the table view cannot disagree.
   */
  const figures = useMemo(
    () =>
      grids.map(({ position, counts, cells }) => {
        const { done, chances } = cellCount(counts, measure)
        const overall = rate(done, chances)
        return { position, done, chances, overall, figure: overall === null ? null : buildRangeFigure(cells, measure, t, lang) }
      }),
    [grids, measure, t, lang]
  )
  const measureName = t(GRID_MEASURE_KEYS[measure])
  const wholePercent = new Intl.NumberFormat(lang, { style: 'percent', maximumFractionDigits: 0 })

  const sizeName = (s: TableSize) =>
    s === 'all' ? t('preflop.players.all') : s === '2' ? t('preflop.players.headsUp') : t('preflop.players.n', { count: Number(s) })

  /** A rate, with the number of chances under it when they differ from the hands column. */
  const rateCell = (done: number, chances: number, showChances: boolean) => {
    const r = rate(done, chances)
    return (
      <td className="rate-cell" title={t('preflop.table.chances', { done: int.format(done), chances: int.format(chances) })}>
        {r === null ? '—' : pct.format(r)}
        {showChances && chances > 0 && <small>{int.format(chances)}</small>}
      </td>
    )
  }
  const statCells = (c: PreflopCounts) => (
    <>
      <td>{int.format(c.hands)}</td>
      {rateCell(c.vpip, c.hands, false)}
      {rateCell(c.pfr, c.hands, false)}
      {rateCell(c.rfi, c.rfiChances, true)}
      {rateCell(c.threeBets, c.threeBetChances, true)}
      {rateCell(c.foldTo3Bets, c.foldTo3BetChances, true)}
    </>
  )

  return (
    <section className="panel">
      <div className="panel-head">
        <h2>{t('preflop.title')}</h2>
        {sizes.length > 1 && (
          <div className="controls">
            <Segmented
              label={t('preflop.players')}
              options={['all', ...sizes]}
              value={tableSize}
              onChange={setSize}
              name={sizeName}
            />
          </div>
        )}
      </div>
      <p className="chart-caption">{t('preflop.caption')}</p>
      <p className="chart-caption">{t('preflop.definitions')}</p>
      {sizes.length > 1 && tableSize === 'all' && <p className="chart-caption">{t('preflop.note.tableSize')}</p>}

      {filtered.length === 0 ? (
        <p className="note">{t('preflop.empty')}</p>
      ) : (
        <>
          <div className="table-scroll">
            <table className="data-table preflop-table">
              <thead>
                <tr>
                  <th scope="col">{t('preflop.table.position')}</th>
                  <th scope="col">{t('preflop.table.hands')}</th>
                  <th scope="col">{t('preflop.stat.vpip')}</th>
                  <th scope="col">{t('preflop.stat.pfr')}</th>
                  <th scope="col">{t('preflop.stat.rfi')}</th>
                  <th scope="col">{t('preflop.stat.threeBet')}</th>
                  <th scope="col">{t('preflop.stat.foldTo3Bet')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ position: p, counts }) => (
                  <tr key={p}>
                    <th scope="row">{p}</th>
                    {statCells(counts)}
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row">{t('preflop.table.all')}</th>
                  {statCells(total)}
                </tr>
              </tfoot>
            </table>
          </div>

          <div className="panel-head subhead">
            <h3>{t('preflop.grid.title')}</h3>
            <div className="controls">
              <Segmented
                label={t('preflop.grid.measure')}
                options={GRID_MEASURES}
                value={measure}
                onChange={setMeasure}
                name={m => t(GRID_MEASURE_KEYS[m])}
              />
            </div>
          </div>
          <p className="chart-caption">{t('preflop.grid.caption')}</p>
          <p className="chart-caption">{t('preflop.grid.caption.profit')}</p>
          {/* One scale for every grid, in place of a colour bar under each. */}
          <div
            className="rate-scale"
            role="img"
            aria-label={t('preflop.grid.scale', { measure: measureName, low: wholePercent.format(0), high: wholePercent.format(1) })}
          >
            <span className="rate-scale-name">{measureName}</span>
            <span>{wholePercent.format(0)}</span>
            <span className="rate-scale-bar" style={{ background: SCALE_GRADIENT }} />
            <span>{wholePercent.format(1)}</span>
          </div>
          <div className="range-grids">
            {figures.map(({ position: p, done, chances, overall, figure }) => (
                <figure key={p} className="range-panel">
                  <figcaption>
                    <strong>{p}</strong>
                    <span className="muted">
                      {overall === null ? '—' : pct.format(overall)} ·{' '}
                      {t(chancesKey(measure), { done: int.format(done), chances: int.format(chances) })}
                    </span>
                  </figcaption>
                  {figure === null ? (
                    // No chance at all from here. Only RFI can come to this, since VPIP and PFR
                    // count every hand dealt: as a rule in the big blind, which folded to has
                    // usually won already. Say so rather than draw a grid with no colour.
                    <div className="range-grid range-grid-empty">{t('preflop.grid.neverFoldedTo')}</div>
                  ) : (
                    <Plot
                      data={figure.traces}
                      layout={figure.layout}
                      config={GRID_CONFIG}
                      useResizeHandler
                      className="range-grid"
                    />
                  )}
                </figure>
            ))}
          </div>
          <details className="table-view">
            <summary>{t('breakdown.table.show')}</summary>
            {figures.map(({ position: p, figure }) =>
              figure === null ? null : (
                <div key={p} className="table-scroll">
                  <table className="data-table range-table">
                    <caption>
                      {p} · {measureName}
                    </caption>
                    <tbody>
                      {figure.rates.map((row, i) => (
                        <tr key={i}>
                          {row.map((r, j) => (
                            <td key={j}>
                              <span className="muted">{cellLabel(i, j)}</span> {r === null ? '—' : pct.format(r)}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
            )}
          </details>
        </>
      )}
    </section>
  )
}
