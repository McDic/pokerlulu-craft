/**
 * Starting hands: the 13×13 grid, and the 15 classes the grid is grouped into for profit.
 *
 * ## The grid
 *
 * Ranks run ace to deuce along both axes. A pair sits on the diagonal, a suited hand above it
 * (row = high card, column = low card) and an offsuit hand below it (row = low card, column =
 * high card), the layout every range chart uses — and the one Pokercraft Local's hand-usage
 * heatmaps use, so the two tools read alike.
 *
 * ## Why profit goes by class, not by cell
 *
 * The grid is for *frequencies* (how often a hand is played or raised). A rate settles after a
 * few dozen hands; a win rate does not — one cracked pair of aces moves a cell by a hundred big
 * blinds. Ten thousand hands spread over 169 cells and six positions leave about ten hands per
 * cell, which says nothing about profit, so profit is reported per class instead, where each
 * class holds hundreds of hands and gets a real confidence interval.
 *
 * The classes are Pokercraft Local's (`web/src/analysis/handClass.ts` there, which explains each
 * boundary): pairs by height, then suited and offsuit hands each split into broadway, ace-x,
 * broadway-x, connector, gapper and trash.
 */

import type { Card } from '../format/handHistory'

/** Ranks in grid order, ace first. */
export const GRID_RANKS = 'AKQJT98765432'

export type HandShape = 'pair' | 'suited' | 'offsuit'

export interface GridCell {
  row: number
  col: number
}

/** Where two hole cards sit in the grid; null if they cannot be read. */
export function gridCell(cards: readonly Card[] | null): GridCell | null {
  if (!cards || cards.length !== 2) return null
  const [a, b] = cards
  const ia = GRID_RANKS.indexOf(a[0])
  const ib = GRID_RANKS.indexOf(b[0])
  if (ia < 0 || ib < 0 || a.length !== 2 || b.length !== 2 || a === b) return null
  const high = Math.min(ia, ib)
  const low = Math.max(ia, ib)
  if (high === low) return { row: high, col: high }
  return a[1] === b[1] ? { row: high, col: low } : { row: low, col: high }
}

export function cellShape(row: number, col: number): HandShape {
  if (row === col) return 'pair'
  return row < col ? 'suited' : 'offsuit'
}

/** The usual name of a cell's hands: `AA`, `AKs`, `AKo`. */
export function cellLabel(row: number, col: number): string {
  const shape = cellShape(row, col)
  const high = GRID_RANKS[Math.min(row, col)]
  const low = GRID_RANKS[Math.max(row, col)]
  if (shape === 'pair') return high + low
  return high + low + (shape === 'suited' ? 's' : 'o')
}

/** How many of the 1,326 two-card combinations a cell holds. */
export function cellCombos(row: number, col: number): number {
  return { pair: 6, suited: 4, offsuit: 12 }[cellShape(row, col)]
}

export type HandClass =
  | 'pairHigh'
  | 'pairMid'
  | 'pairLow'
  | 'suitedBroadway'
  | 'suitedAce'
  | 'suitedBroadwayX'
  | 'suitedConnector'
  | 'suitedGapper'
  | 'suitedTrash'
  | 'offsuitBroadway'
  | 'offsuitAce'
  | 'offsuitBroadwayX'
  | 'offsuitConnector'
  | 'offsuitGapper'
  | 'offsuitTrash'

/** Display order: taxonomic, so a chart does not reshuffle when the data changes. */
export const HAND_CLASSES: readonly HandClass[] = [
  'pairHigh',
  'pairMid',
  'pairLow',
  'suitedBroadway',
  'suitedAce',
  'suitedBroadwayX',
  'suitedConnector',
  'suitedGapper',
  'suitedTrash',
  'offsuitBroadway',
  'offsuitAce',
  'offsuitBroadwayX',
  'offsuitConnector',
  'offsuitGapper',
  'offsuitTrash',
]

/** Rank strength, deuce = 0 … ace = 12. */
const strength = (rank: string) => 12 - GRID_RANKS.indexOf(rank)
const ACE = strength('A')
const TEN = strength('T')
const SIX = strength('6')

/**
 * The class two hole cards belong to; null if they cannot be read.
 *
 * The order of the tests is the taxonomy: broadway before ace-x (AKs is broadway), ace-x before
 * connector (A5s is an ace), connector before broadway-x (T9s is a connector), broadway-x before
 * gapper (K9s is a king-x, not a gapper).
 */
export function handClass(cards: readonly Card[] | null): HandClass | null {
  const cell = gridCell(cards)
  if (!cell) return null
  const shape = cellShape(cell.row, cell.col)
  const high = strength(GRID_RANKS[Math.min(cell.row, cell.col)])
  const low = strength(GRID_RANKS[Math.max(cell.row, cell.col)])

  if (shape === 'pair') {
    if (high >= TEN) return 'pairHigh'
    if (high >= SIX) return 'pairMid'
    return 'pairLow'
  }

  const gap = high - low
  const prefix = shape === 'suited' ? 'suited' : 'offsuit'
  if (low >= TEN) return `${prefix}Broadway`
  if (high === ACE) return `${prefix}Ace`
  if (gap === 1) return `${prefix}Connector`
  if (high >= TEN) return `${prefix}BroadwayX`
  if (gap <= 3) return `${prefix}Gapper`
  return `${prefix}Trash`
}
