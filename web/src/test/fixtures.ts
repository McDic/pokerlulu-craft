/**
 * Synthetic Pokerlulu payloads, shaped after what Pokerlulu's own client reads.
 *
 * `ringLog` builds a raw action log from a compact script, so each test states the hand it is
 * about (who posted, who acted, who won) rather than a wall of JSON.
 */

/** Log card: numId counts from the ace (0 = A … 12 = K), shapeId is ♠♥♦♣. */
export function logCard(card: string): { numId: number; shapeId: number } {
  return { numId: 'A23456789TJQK'.indexOf(card[0]), shapeId: 'shdc'.indexOf(card[1]) }
}

export interface LogPlayer {
  seat: number
  uid: string
  nick?: string
  stack: number
  hand?: string[]
}

export interface RingLogSpec {
  id?: string
  players: LogPlayer[]
  button: number
  sbSeat: number
  bbSeat: number
  sb: number
  bb: number
  startBet: number[]
  antes?: number[]
  isBombPot?: boolean
  /** Ordered events after `start`: `['bet', seat, amount, label]`, `['round', name, board]`, … */
  events: Array<
    | ['bet', number, number, string]
    | ['round', string, string[][], Array<{ uid: string; cards: string[] }>?]
    | ['win', Array<[number, number]>, Array<[number, number[]]>?]
    | ['finish', number[] | null]
    | ['raw', string, unknown]
  >
  timestamp?: number
}

export function ringLog(spec: RingLogSpec) {
  const ts = spec.timestamp ?? 1_765_000_000_000
  const startStacks: number[] = []
  for (const p of spec.players) startStacks[p.seat] = p.stack
  const log: Array<{ cmd: string; timestamp: number; data: unknown }> = [
    { cmd: 'tableIdx', timestamp: ts, data: { tableIdx: 1 } },
    {
      cmd: 'player',
      timestamp: ts,
      data: {
        playerInfo: spec.players.map(p => ({
          seatIdx: p.seat,
          uid: p.uid,
          nick: p.nick ?? p.uid,
          stack: p.stack,
          hand: (p.hand ?? []).map(logCard),
        })),
      },
    },
    {
      cmd: 'start',
      timestamp: ts + 1,
      data: {
        blindInfo: {
          sb: spec.sb,
          bb: spec.bb,
          sbIdx: spec.sbSeat,
          bbIdx: spec.bbSeat,
          dIdx: spec.button,
          lv: 1,
        },
        handNum: 42,
        startBet: spec.startBet,
        antes: spec.antes ?? [],
        isBombPot: spec.isBombPot ?? false,
        stacks: startStacks,
        gameMode: 2,
        bettingRule: 'no-limit',
      },
    },
  ]
  let t = ts + 2
  for (const ev of spec.events) {
    t++
    switch (ev[0]) {
      case 'bet':
        log.push({ cmd: 'betting', timestamp: t, data: { seatIdx: ev[1], amount: ev[2], retAction: ev[3] } })
        break
      case 'round':
        log.push({
          cmd: 'endRound',
          timestamp: t,
          data: {
            roundName: ev[1],
            board: ev[2].map(run => run.map(logCard)),
            pot: { pot: [], total: 0 },
            showCards: (ev[3] ?? []).map(s => ({ uid: s.uid, cards: s.cards.map(logCard) })),
          },
        })
        break
      case 'win':
        log.push({
          cmd: 'winner',
          timestamp: t,
          data: {
            winner: ev[1].map(([seatIdx, addedAmount]) => ({ seatIdx, addedAmount })),
            winnerInfo: (ev[2] ?? []).map(([runIndex, winnerIdx]) => ({ runIndex, winnerIdx })),
          },
        })
        break
      case 'finish':
        log.push({ cmd: 'finish', timestamp: t, data: { handNum: 42, showCards: [], stacks: ev[1] ?? undefined } })
        break
      case 'raw':
        log.push({ cmd: ev[1], timestamp: t, data: ev[2] })
        break
    }
  }
  return { id: spec.id ?? 'h1', gameId: 'game-1', at: Math.floor(ts / 1000), log }
}

/** Final stacks implied by a settlement: start − invested + won, per seat. */
export function finalStacks(start: Record<number, number>, delta: Record<number, number>): number[] {
  const out: number[] = []
  for (const [seat, stack] of Object.entries(start)) out[Number(seat)] = stack + (delta[Number(seat)] ?? 0)
  return out
}

/** A day-summary payload in Pokerlulu's columnar shape. */
export function dayPayload(
  day: string,
  hands: Array<{
    id: string
    hole: string
    profit: number
    position?: string
    handNum?: number
    pot?: number
    board?: string
  }>,
  session = { id: 's1', gameId: 'game-1', tableIdx: 1, sb: 50, bb: 100, tableNo: 7, tableKind: 'normal' }
) {
  return {
    day,
    start: 1_765_000_000,
    ids: hands.map(h => h.id),
    gap: hands.map((_, i) => (i === 0 ? 0 : 60)),
    ses: hands.map(() => 0),
    sessions: [session],
    handNum: hands.map((h, i) => h.handNum ?? i + 1),
    position: hands.map(h => h.position ?? 'BTN'),
    hole: hands.map(h => h.hole),
    board: hands.map(h => h.board ?? null),
    runs: hands.map(() => 1),
    pot: hands.map(h => h.pot ?? null),
    profit: hands.map(h => h.profit),
    ev: hands.map(h => h.profit),
    equity: hands.map(() => null),
    partial: false,
  }
}
