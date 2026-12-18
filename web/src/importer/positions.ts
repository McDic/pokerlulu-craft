/**
 * Table positions, named from the button (see {@link Position}).
 */

import type { Player, Position } from '../format/handHistory'

/**
 * Names every seat from the button, as described on {@link Position}.
 *
 * The blinds are the seats the hand itself names (who posted the small blind, whom the summary
 * calls the big blind) rather than seat arithmetic, so a dead small blind or a player posting out
 * of turn cannot shift everyone else's name. `span` only has to be at least the highest seat
 * number: seats are ordered clockwise from the one after the button.
 */
export function assignPositions(
  players: Player[],
  buttonSeat: number,
  sbSeat: number | null,
  bbSeat: number | null
): void {
  if (players.length === 0) return
  const span = Math.max(9, ...players.map(p => p.seat + 1))
  // Clockwise from the seat after the button; the button itself comes last.
  const clockwise = [...players].sort(
    (a, b) => mod(a.seat - buttonSeat - 1, span) - mod(b.seat - buttonSeat - 1, span)
  )

  if (players.length === 2) {
    for (const p of players) p.position = p.seat === bbSeat ? 'BB' : 'BTN'
    return
  }

  const middle: Player[] = []
  for (const p of clockwise) {
    if (p.seat === buttonSeat) p.position = 'BTN'
    else if (p.seat === sbSeat) p.position = 'SB'
    else if (p.seat === bbSeat) p.position = 'BB'
    else middle.push(p)
  }
  // `middle` runs from first to act to the seat before the button.
  const late: Position[] = ['LJ', 'HJ', 'CO']
  const early: Position[] = ['UTG', 'UTG+1', 'UTG+2']
  const lateCount = Math.min(3, middle.length)
  const earlyCount = middle.length - lateCount
  middle.forEach((p, i) => {
    p.position =
      i < earlyCount ? (early[i] ?? null) : late[late.length - lateCount + (i - earlyCount)]
  })
}

function mod(n: number, m: number): number {
  return ((n % m) + m) % m
}
