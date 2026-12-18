/**
 * The table-size filter that the Preflop and Postflop sections share: one table size (players
 * dealt in, six down to heads-up), or every table at once.
 */

import { useTranslation } from 'react-i18next'
import { Segmented } from './Segmented'
import type { TableSize } from './useTableSize'

export function TableSizeControl({
  sizes,
  value,
  onChange,
}: {
  sizes: readonly TableSize[]
  value: TableSize
  onChange: (size: TableSize) => void
}) {
  const { t } = useTranslation()
  const name = (s: TableSize) =>
    s === 'all' ? t('preflop.players.all') : s === '2' ? t('preflop.players.headsUp') : t('preflop.players.n', { count: Number(s) })
  return <Segmented label={t('preflop.players')} options={['all', ...sizes]} value={value} onChange={onChange} name={name} />
}
