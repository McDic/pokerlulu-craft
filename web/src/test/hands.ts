/**
 * A complete {@link HandHistory} with neutral defaults, for tests that care about a few fields.
 *
 * Each test states only what its hand is about; everything else is an empty six-max hand.
 */

import type { HandHistory } from '../format/handHistory'

export function testHand(fields: Partial<HandHistory> = {}): HandHistory {
  return {
    id: 'h',
    startedAt: 0,
    table: '홀덤 1',
    maxSeats: 6,
    source: '홀덤 1_261201_1200.txt',
    sb: 50,
    bb: 100,
    buttonSeat: 1,
    heroSeat: 1,
    players: [],
    posts: [],
    streets: { preflop: [], flop: [], turn: [], river: [] },
    board: [],
    results: [],
    rake: 0,
    jackpotFee: 0,
    ...fields,
  }
}
