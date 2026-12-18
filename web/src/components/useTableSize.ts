/** The state behind the table-size filter (see TableSize.tsx). */

import { useMemo, useState } from 'react'

/** Players dealt in, as a string for the control; `all` mixes every table size. */
export type TableSize = string

/**
 * The table sizes the records were played at (largest first), the one chosen, and the records at
 * it. A choice that no longer exists (another file loaded) falls back to every table.
 */
export function useTableSize<R extends { players: number }>(records: readonly R[]) {
  const sizes = useMemo(
    () => [...new Set(records.map(r => r.players))].sort((a, b) => b - a).map(String),
    [records]
  )
  const [size, setSize] = useState<TableSize>('all')
  const tableSize = sizes.includes(size) ? size : 'all'
  const filtered = useMemo(
    () => (tableSize === 'all' ? records : records.filter(r => String(r.players) === tableSize)),
    [records, tableSize]
  )
  return { sizes, tableSize, setSize, filtered }
}
