/**
 * Postflop: how the flops the hero saw ended (WTSD, W$SD, WWSF), for every flop and grouped by pot
 * type, flop position and preflop role. Frequencies only; what each kind of flop won or lost is in
 * the results breakdown, grouped the same way. The table-size filter is the Preflop section's.
 */

import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import type { PostflopCounts, PostflopGrouping } from '../analysis/postflop'
import { countBy, countRecords, postflopRecords } from '../analysis/postflop'
import type { HeroHand } from '../analysis/heroResults'
import { rate } from '../analysis/preflop'
import type { TranslationKey } from '../i18n'
import { TableSizeControl } from './TableSize'
import { useTableSize } from './useTableSize'

const GROUPINGS: readonly { grouping: PostflopGrouping; title: TranslationKey; prefix: string }[] = [
  { grouping: 'potType', title: 'postflop.group.potType', prefix: 'postflop.potType' },
  { grouping: 'flopPosition', title: 'postflop.group.flopPosition', prefix: 'postflop.flopPosition' },
  { grouping: 'role', title: 'postflop.group.role', prefix: 'postflop.role' },
]

/** The table's columns: the row's name, flops seen and the three rates. */
const COLUMNS = 5

export function Postflop({ heroes }: { heroes: HeroHand[] }) {
  const { t, i18n } = useTranslation()
  const lang = i18n.resolvedLanguage ?? 'en'
  const int = new Intl.NumberFormat(lang)
  const pct = new Intl.NumberFormat(lang, { style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1 })

  const records = useMemo(() => postflopRecords(heroes.map(h => h.hand)), [heroes])
  const { sizes, tableSize, setSize, filtered } = useTableSize(records)
  const total = useMemo(() => countRecords(filtered), [filtered])
  const groups = useMemo(
    () => GROUPINGS.map(g => ({ ...g, rows: countBy(filtered, g.grouping) })),
    [filtered]
  )

  /** A rate, with the number of chances under it when they differ from the flops column. */
  const rateCell = (done: number, chances: number, showChances: boolean) => {
    const r = rate(done, chances)
    return (
      <td className="rate-cell" title={t('preflop.table.chances', { done: int.format(done), chances: int.format(chances) })}>
        {r === null ? '—' : pct.format(r)}
        {showChances && chances > 0 && <small>{int.format(chances)}</small>}
      </td>
    )
  }
  const statCells = (c: PostflopCounts) => (
    <>
      <td>{int.format(c.flops)}</td>
      {rateCell(c.showdowns, c.flops, false)}
      {rateCell(c.showdownsWon, c.showdowns, true)}
      {rateCell(c.flopsWon, c.flops, false)}
    </>
  )

  return (
    <section className="panel">
      <div className="panel-head">
        <h2>{t('postflop.title')}</h2>
        {sizes.length > 1 && (
          <div className="controls">
            <TableSizeControl sizes={sizes} value={tableSize} onChange={setSize} />
          </div>
        )}
      </div>
      <p className="chart-caption">{t('postflop.caption')}</p>
      <p className="chart-caption">{t('postflop.definitions')}</p>
      <p className="chart-caption">{t('postflop.groups')}</p>

      {filtered.length === 0 ? (
        <p className="note">{t('postflop.empty')}</p>
      ) : (
        <div className="table-scroll">
          <table className="data-table postflop-table">
            <thead>
              <tr>
                <th scope="col">{t('postflop.table.flop')}</th>
                <th scope="col">{t('postflop.table.flops')}</th>
                <th scope="col">{t('postflop.stat.wtsd')}</th>
                <th scope="col">{t('postflop.stat.wsd')}</th>
                <th scope="col">{t('postflop.stat.wwsf')}</th>
              </tr>
            </thead>
            <tbody className="postflop-all">
              <tr>
                <th scope="row">{t('postflop.table.all')}</th>
                {statCells(total)}
              </tr>
            </tbody>
            {groups.map(({ grouping, title, prefix, rows }) => (
              <tbody key={grouping}>
                <tr className="group-head">
                  <th scope="colgroup" colSpan={COLUMNS}>
                    {t(title)}
                  </th>
                </tr>
                {rows.map(({ group, counts }) => (
                  <tr key={group}>
                    <th scope="row">{t(`${prefix}.${group}` as TranslationKey)}</th>
                    {statCells(counts)}
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
        </div>
      )}
    </section>
  )
}
