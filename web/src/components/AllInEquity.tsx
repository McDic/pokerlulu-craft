/**
 * All-in equity: the hero's all-ins by equity when the money went in, and how they ended
 * (`visualization/allInChart.ts`), with the same numbers as a table.
 *
 * The equities are worked out in the background once the section first comes into view, by the
 * store the profit graph's all-in EV view shares (`equity/allInStore.ts`): whichever asks first
 * does the work, and the other finds it done.
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { HeroHand } from '../analysis/heroResults'
import type { AllInResult } from '../analysis/allIn'
import type { AllInStore } from '../equity/allInStore'
import { allInStore } from '../equity/allInStore'
import type { LuckScoreRange } from '../equity/luck'
import { computeLuckScores, upperTail } from '../equity/luck'
import { useAllInEv } from '../equity/useAllInEv'
import { allInCaption, bandAllIns, bandLabel, buildAllInFigure, OUTCOME_KEYS, OUTCOMES } from '../visualization/allInChart'
import { PLOT_CONFIG } from '../visualization/plotConfig'
import Plot from './plot'
import { useNarrowScreen } from './useNarrowScreen'
import { useSeen } from './useSeen'

/** `store` is for tests; the app uses the one shared store. */
export function AllInEquity({ heroes, store = allInStore }: { heroes: HeroHand[]; store?: AllInStore }) {
  const { t, i18n } = useTranslation()
  const lang = i18n.resolvedLanguage ?? 'en'
  const narrow = useNarrowScreen()
  const section = useRef<HTMLElement>(null)
  const seen = useSeen(section)
  const allIn = useAllInEv(heroes, seen, store)

  const results = allIn.status === 'done' ? allIn.results : null
  const bands = useMemo(() => (results ? bandAllIns(results.values()) : null), [results])
  const total = allIn.found.spots.length
  const luck = useLuckScore(results)
  const figure = useMemo(
    () => (bands && total > 0 ? buildAllInFigure(bands, t, lang, narrow) : null),
    [bands, total, t, lang, narrow]
  )

  const int = new Intl.NumberFormat(lang)
  const dec = new Intl.NumberFormat(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 })
  const pct = new Intl.NumberFormat(lang, { style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1 })

  /** Progress, the summary, or why there is nothing to draw. */
  const notes: string[] = []
  if (total === 0) notes.push(t('chart.allIn.none'))
  else if (allIn.status === 'running') {
    notes.push(t('allIn.running', { done: int.format(allIn.done), total: int.format(allIn.total) }))
  } else if (allIn.status === 'unavailable') notes.push(t('allIn.unavailable'))
  else if (allIn.status === 'error') notes.push(t('allIn.error', { message: allIn.message }))
  else if (bands) {
    const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0)
    notes.push(
      t('chart.allIn.summary', {
        hands: int.format(total),
        won: int.format(sum(bands.counts.won)),
        split: int.format(sum(bands.counts.split)),
        lost: int.format(sum(bands.counts.lost)),
        expected: dec.format(sum(bands.equity)),
        actual: dec.format(sum(bands.shareWon)),
      })
    )
    if (luck === 'failed') notes.push(t('chart.allIn.luckFailed'))
    else if (luck) {
      // Signed, and never "-0.00": a result on expectation comes out of the core at about -3e-16.
      const score = new Intl.NumberFormat(lang, { signDisplay: 'exceptZero', minimumFractionDigits: 2, maximumFractionDigits: 2 })
      notes.push(
        t('chart.allIn.luck', {
          score: score.format(luck.middle),
          top: pct.format(upperTail(luck.middle)),
          lower: score.format(luck.lower),
          upper: score.format(luck.upper),
        })
      )
    }
  }
  if (allIn.found.unknown > 0) notes.push(t('chart.allIn.unknown', { count: allIn.found.unknown }))

  return (
    <section className="panel" ref={section}>
      <div className="panel-head">
        <h2>{t('chart.allIn.title')}</h2>
      </div>
      {allInCaption(t).map((line, i) => (
        <p key={i} className="chart-caption">
          {line}
        </p>
      ))}
      {notes.map((line, i) => (
        <p key={`note${i}`} className="chart-caption ev-note" role="status">
          {line}
        </p>
      ))}
      {figure && bands && (
        <>
          <Plot
            data={figure.traces}
            layout={figure.layout}
            config={PLOT_CONFIG}
            useResizeHandler
            style={{ width: '100%', height: narrow ? '520px' : '600px' }}
          />
          <details className="table-view">
            <summary>{t('breakdown.table.show')}</summary>
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th scope="col">{t('chart.allIn.table.band')}</th>
                    <th scope="col">{t('chart.allIn.table.hands')}</th>
                    {OUTCOMES.map(o => (
                      <th key={o} scope="col">
                        {t(OUTCOME_KEYS[o])}
                      </th>
                    ))}
                    <th scope="col">{t('chart.allIn.table.equity')}</th>
                    <th scope="col">{t('chart.allIn.table.wonShare')}</th>
                  </tr>
                </thead>
                <tbody>
                  {bands.equity.map((equity, i) => {
                    const n = OUTCOMES.reduce((s, o) => s + bands.counts[o][i], 0)
                    // An empty band is a gap on the chart, not a row.
                    if (n === 0) return null
                    return (
                      <tr key={i}>
                        <th scope="row">{bandLabel(i, lang)}</th>
                        <td>{int.format(n)}</td>
                        {OUTCOMES.map(o => (
                          <td key={o}>{int.format(bands.counts[o][i])}</td>
                        ))}
                        <td>{pct.format(equity / n)}</td>
                        <td>{pct.format(bands.shareWon[i] / n)}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </details>
        </>
      )}
    </section>
  )
}

/**
 * The luck score of these results (`equity/luck.ts`): undefined while it is being worked out or
 * when there is nothing to score, 'failed' if the equity module would not load.
 */
function useLuckScore(results: ReadonlyMap<string, AllInResult> | null): LuckScoreRange | 'failed' | undefined {
  const [luck, setLuck] = useState<{ of: ReadonlyMap<string, AllInResult>; score: LuckScoreRange | 'failed' | null } | null>(null)
  useEffect(() => {
    if (!results) return
    let current = true
    computeLuckScores(results.values()).then(
      score => current && setLuck({ of: results, score }),
      () => current && setLuck({ of: results, score: 'failed' })
    )
    return () => {
      current = false
    }
  }, [results])
  // A score worked out for other results (before a file was added) is not shown.
  return luck && luck.of === results && luck.score !== null ? luck.score : undefined
}
