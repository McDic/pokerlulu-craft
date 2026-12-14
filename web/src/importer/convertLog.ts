/**
 * One Pokerlulu ring-game action log → one {@link HandHistory}.
 *
 * ## The raw log
 *
 * `{ id, gameId, at, log: [{ cmd, timestamp, data }, …] }`, one entry per table event:
 *
 *   player    `data.playerInfo[]`: seatIdx, uid, nick, stack, hand (hole cards)
 *   start     blinds (`blindInfo`: sb, bb, sbIdx, bbIdx, dIdx), `startBet[seat]` (blinds, straddle,
 *             posts), `antes[seat]`, `stacks[seat]` (before any forced bet), isBombPot, gameMode
 *   betting   one action: seatIdx, `amount` (chips added *by this action*), retAction (label)
 *   endRound  a street closed: `roundName` is the street that *starts* next, `board[run]` the
 *             cards so far, `showCards[]` hands turned face up at this point
 *   winner    `winner[]`: seatIdx, addedAmount (chips collected, after rake);
 *             `winnerInfo[]`: runIndex, winnerIdx[] (who won each run)
 *   finish    `stacks[seat]` after the hand, `showCards[]`
 *   event     side events: run-it-twice offers, 7-2 bonus, squid chips, Pokerlulu's all-in EV
 *
 * This shape was read out of Pokerlulu's own hand-replay code. Anything it does not recognise is
 * reported as a warning rather than skipped.
 *
 * ## Checks
 *
 * Every seat's `won - invested` must equal its final stack minus its starting stack, when the log
 * records both. A mismatch means the converter lost or invented chips somewhere, and the hand is
 * flagged. Rake is what the pot lost between going in and coming out, so it cannot be negative.
 */

import { cardsFromLog, sameCards } from '../format/cards'
import type {
  Action,
  ActionKind,
  Card,
  HandHistory,
  Player,
  Position,
  Post,
  PostKind,
  Run,
  SeatResult,
  Street,
} from '../format/handHistory'
import { STREETS } from '../format/handHistory'
import type { SummaryRow } from './daySummary'
import { asNum, asObj, asStr, numArray, toEpochMs } from './rawExport'
import type { Obj } from './rawExport'
import type { ImportWarning } from './warnings'

export interface ConvertContext {
  /** The hero's Pokerlulu uid, if already known for this export. */
  heroUid?: string | null
  /** This hand's day-summary row, if any. Used for hero lookup, table number and a cross-check. */
  summary?: SummaryRow | null
}

export interface ConvertResult {
  hand: HandHistory | null
  warnings: ImportWarning[]
}

const KNOWN_COMMANDS = new Set([
  'player',
  'start',
  'betting',
  'endRound',
  'winner',
  'finish',
  'event',
  'tableIdx',
  // Carried for the live table; their content is repeated in `start`.
  'ante',
  'bombpot',
])

/** Betting labels that are forced bets rather than decisions, mapped to their post kind. */
const FORCED_LABELS: Record<string, PostKind> = {
  sb: 'sb',
  bb: 'bb',
  straddle: 'straddle',
  ante: 'ante',
  'all ante': 'ante',
  'bb ante': 'ante',
  'bomb pot': 'bombpot',
}

const DECISION_LABELS = new Set(['fold', 'check', 'call', 'bet', 'raise', 'all-in', 'allin'])

/** Labels with no chips and no decision attached (Pokerlulu UI markers). */
const INERT_LABELS = new Set(['none', 'equity'])

const ROUND_TO_STREET: Record<string, Street> = {
  'pre-flop': 'preflop',
  preflop: 'preflop',
  flop: 'flop',
  turn: 'turn',
  river: 'river',
}

/** Everything a hand needs that only the log can tell. */
interface LogEntry {
  cmd: string
  timestamp: unknown
  data: unknown
}

function readEntries(raw: unknown): LogEntry[] | null {
  const obj = asObj(raw)
  const list = Array.isArray(raw) ? raw : obj && Array.isArray(obj.log) ? obj.log : null
  if (!list) return null
  const entries: LogEntry[] = []
  for (const item of list) {
    const e = asObj(item)
    if (e && typeof e.cmd === 'string') {
      entries.push({ cmd: e.cmd, timestamp: e.timestamp, data: e.data })
    }
  }
  return entries
}

export function convertLog(id: string, raw: unknown, ctx: ConvertContext = {}): ConvertResult {
  const warnings: ImportWarning[] = []
  const warn = (code: ImportWarning['code'], detail?: string) =>
    warnings.push({ code, handId: id, detail })

  const entries = readEntries(raw)
  if (!entries) {
    warn('logUnreadable', 'no log entries')
    return { hand: null, warnings }
  }
  const rawObj = asObj(raw)
  const summary = ctx.summary ?? null

  // ---- Pass 1: who is at the table, and how the hand starts ---------------------------------
  let playerInfo: Obj[] | null = null
  let start: Obj | null = null
  let tableIdx: number | null = null
  for (const e of entries) {
    if (e.cmd === 'player' && !playerInfo) {
      const d = asObj(e.data)
      const list = d && Array.isArray(d.playerInfo) ? d.playerInfo : Array.isArray(e.data) ? e.data : null
      if (list) playerInfo = list.map(asObj).filter((p): p is Obj => p !== null)
    } else if (e.cmd === 'start' && !start) {
      start = asObj(e.data)
    } else if (e.cmd === 'tableIdx' && tableIdx === null) {
      tableIdx = asNum(asObj(e.data)?.tableIdx)
    }
  }
  if (!playerInfo || playerInfo.length === 0 || !start) {
    warn('logUnreadable', !start ? 'no start event' : 'no players')
    return { hand: null, warnings }
  }

  // `blindInfo` holds the blinds; Pokerlulu's client also accepts them at the top level.
  const blind = { ...start, ...(asObj(start.blindInfo) ?? {}) }
  const sb = asNum(blind.sb) ?? summary?.sb ?? 0
  const bb = asNum(blind.bb) ?? summary?.bb ?? 0
  const sbSeat = asNum(blind.sbIdx)
  const bbSeat = asNum(blind.bbIdx)
  const buttonSeat = asNum(blind.dIdx) ?? -1
  const bombPot = start.isBombPot === true
  const startBet = numArray(start.startBet)
  const antes = numArray(start.antes)
  const startStacks = Array.isArray(start.stacks) ? numArray(start.stacks) : null

  // ---- Players ------------------------------------------------------------------------------
  const players: Player[] = []
  const rawHands = new Map<number, Card[] | null>()
  for (const p of playerInfo) {
    const seat = asNum(p.seatIdx)
    if (seat === null) continue
    rawHands.set(seat, cardsFromLog(p.hand))
    players.push({
      seat,
      uid: asStr(p.uid) ?? '',
      name: asStr(p.nick) ?? '',
      position: null,
      stack: startStacks?.[seat] ?? asNum(p.stack) ?? 0,
      cards: null,
    })
  }
  players.sort((a, b) => a.seat - b.seat)
  assignPositions(players, buttonSeat, sbSeat, bbSeat)

  // ---- Hero ---------------------------------------------------------------------------------
  let heroSeat: number | null = null
  if (ctx.heroUid) heroSeat = players.find(p => p.uid === ctx.heroUid)?.seat ?? null
  if (heroSeat === null && summary?.hole) {
    for (const [seat, cards] of rawHands) {
      if (cards && cards.length >= 2 && sameCards(cards.slice(0, 2), summary.hole)) heroSeat = seat
    }
  }
  if (heroSeat === null) warn('heroNotFound')

  // ---- Settlement state ---------------------------------------------------------------------
  const seats = players.map(p => p.seat)
  const invested = new Map<number, number>(seats.map(s => [s, 0]))
  const returned = new Map<number, number>(seats.map(s => [s, 0]))
  const won = new Map<number, number>(seats.map(s => [s, 0]))
  const behind = new Map<number, number>(players.map(p => [p.seat, p.stack]))
  /** This street's contribution per seat: what a call has to match. */
  let streetBet = new Map<number, number>()
  let toMatch = 0

  const put = (seat: number, amount: number) => {
    invested.set(seat, (invested.get(seat) ?? 0) + amount)
    behind.set(seat, (behind.get(seat) ?? 0) - amount)
  }

  // ---- Forced bets --------------------------------------------------------------------------
  const posts: Post[] = []
  antes.forEach((amount, seat) => {
    if (amount > 0) {
      posts.push({ seat, kind: 'ante', amount })
      put(seat, amount)
    }
  })
  if (bombPot) {
    startBet.forEach((amount, seat) => {
      if (amount > 0) {
        posts.push({ seat, kind: 'bombpot', amount })
        put(seat, amount)
      }
    })
  } else {
    const blindPosts: Post[] = []
    let straddled = false
    startBet.forEach((amount, seat) => {
      if (amount <= 0) return
      let kind: PostKind
      if (seat === sbSeat) kind = 'sb'
      else if (seat === bbSeat) kind = 'bb'
      // Pokerlulu's replay treats the first forced bet above the big blind as the straddle.
      else if (amount > bb && !straddled) {
        kind = 'straddle'
        straddled = true
      } else kind = 'post'
      blindPosts.push({ seat, kind, amount })
      put(seat, amount)
      streetBet.set(seat, amount)
    })
    const order: PostKind[] = ['sb', 'bb', 'straddle', 'post']
    blindPosts.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || a.seat - b.seat)
    posts.push(...blindPosts)
    toMatch = Math.max(bb, ...streetBet.values())
  }

  // ---- Pass 2: the hand, event by event -----------------------------------------------------
  const streets: Record<Street, Action[]> = { preflop: [], flop: [], turn: [], river: [] }
  let street: Street = 'preflop'
  let boards: Card[][] = []
  const runWinners = new Map<number, number[]>()
  const shown = new Map<string, Card[]>()
  let finalStacks: number[] | null = null
  let startedAt: number | null = null
  const seenUnknown = new Set<string>()

  const noteShown = (list: unknown) => {
    if (!Array.isArray(list)) return
    for (const item of list) {
      const s = asObj(item)
      const uid = s && asStr(s.uid)
      const cards = s && cardsFromLog(s.cards)
      if (uid && cards && cards.length > 0) shown.set(uid, cards)
    }
  }

  for (const e of entries) {
    startedAt ??= toEpochMs(e.timestamp)
    const d = asObj(e.data)

    switch (e.cmd) {
      case 'betting': {
        if (!d) break
        const seat = asNum(d.seatIdx)
        if (seat === null || !invested.has(seat)) {
          warn('unknownAction', `action for unknown seat ${String(d.seatIdx)}`)
          break
        }
        const amount = asNum(d.amount) ?? 0
        const label = String(d.retAction ?? '').toLowerCase()

        if (label === 'return') {
          invested.set(seat, (invested.get(seat) ?? 0) - amount)
          returned.set(seat, (returned.get(seat) ?? 0) + amount)
          behind.set(seat, (behind.get(seat) ?? 0) + amount)
          streetBet.set(seat, (streetBet.get(seat) ?? 0) - amount)
          break
        }
        if (label in FORCED_LABELS) {
          posts.push({ seat, kind: FORCED_LABELS[label], amount })
          put(seat, amount)
          if (FORCED_LABELS[label] !== 'ante') {
            streetBet.set(seat, (streetBet.get(seat) ?? 0) + amount)
            toMatch = Math.max(toMatch, streetBet.get(seat) ?? 0)
          }
          break
        }
        if (INERT_LABELS.has(label) && amount === 0) break
        if (!DECISION_LABELS.has(label) && !seenUnknown.has(label)) {
          seenUnknown.add(label)
          warn('unknownAction', `retAction "${String(d.retAction)}"`)
        }

        const total = (streetBet.get(seat) ?? 0) + amount
        let kind: ActionKind
        if (label === 'fold') kind = 'fold'
        else if (amount === 0) kind = 'check'
        else if (total <= toMatch) kind = 'call'
        else kind = toMatch === 0 ? 'bet' : 'raise'

        if (amount > 0) put(seat, amount)
        streetBet.set(seat, total)
        toMatch = Math.max(toMatch, total)
        streets[street].push({
          seat,
          kind,
          amount,
          total,
          allIn: kind !== 'fold' && (behind.get(seat) ?? 0) <= 0,
        })
        break
      }

      case 'endRound': {
        if (!d) break
        const parsed = parseBoards(d.board)
        if (parsed) boards = parsed
        noteShown(d.showCards)
        const next = ROUND_TO_STREET[String(d.roundName ?? '').toLowerCase()]
        if (next) street = next
        streetBet = new Map()
        toMatch = 0
        break
      }

      case 'winner': {
        if (!d) break
        for (const item of Array.isArray(d.winner) ? d.winner : []) {
          const w = asObj(item)
          const seat = w && asNum(w.seatIdx)
          const amount = w && asNum(w.addedAmount)
          if (seat !== null && seat !== undefined && amount !== null && amount !== undefined) {
            won.set(seat, (won.get(seat) ?? 0) + amount)
          }
        }
        for (const item of Array.isArray(d.winnerInfo) ? d.winnerInfo : []) {
          const w = asObj(item)
          if (!w) continue
          const run = asNum(w.runIndex) ?? 0
          const list = runWinners.get(run) ?? []
          for (const s of numArray(w.winnerIdx)) if (!list.includes(s)) list.push(s)
          runWinners.set(run, list)
        }
        break
      }

      case 'finish': {
        if (!d) break
        noteShown(d.showCards)
        if (Array.isArray(d.stacks)) finalStacks = numArray(d.stacks)
        break
      }

      default:
        if (!KNOWN_COMMANDS.has(e.cmd) && !seenUnknown.has('cmd:' + e.cmd)) {
          seenUnknown.add('cmd:' + e.cmd)
          warn('unknownCommand', e.cmd)
        }
    }
  }

  // ---- Cards --------------------------------------------------------------------------------
  for (const p of players) {
    if (p.seat === heroSeat) {
      const own = rawHands.get(p.seat)
      p.cards = own && own.length > 0 ? own : (summary?.hole ?? null)
    } else {
      p.cards = shown.get(p.uid) ?? null
    }
  }

  // ---- Settlement ---------------------------------------------------------------------------
  const results: SeatResult[] = players.map(p => {
    const inv = invested.get(p.seat) ?? 0
    const w = won.get(p.seat) ?? 0
    return { seat: p.seat, invested: inv, returned: returned.get(p.seat) ?? 0, won: w, net: w - inv }
  })
  const runCount = Math.max(boards.length, runWinners.size, 1)

  // The stack check: every seat's net must equal its final stack minus its starting stack.
  if (startStacks && finalStacks) {
    const off: string[] = []
    for (const r of results) {
      const final = finalStacks[r.seat]
      if (final === undefined) continue
      const gap = final - startStacks[r.seat] - r.net
      if (gap === 0) continue
      if (gap > 0 && runCount > 1) {
        // Pokerlulu quirk: in a hand run more than once, the winner log can leave out a later
        // run's share of a side pot that was won uncontested, although the chips are paid (with no
        // rake taken). The next hand starts from the larger stack, so the stack is the truth and
        // the payout is credited from it. Seen in both run-twice hands with a side pot in 11k.
        r.won += gap
        r.net += gap
        warn('unloggedPayout', `seat ${r.seat}: ${gap} paid but not in the winner log`)
      } else {
        off.push(`seat ${r.seat}: net ${r.net}, stacks ${final - startStacks[r.seat]}`)
      }
    }
    if (off.length > 0) warn('stackMismatch', off.join('; '))
  }

  const totalIn = results.reduce((s, r) => s + r.invested, 0)
  const totalOut = results.reduce((s, r) => s + r.won, 0)
  const rake = totalIn - totalOut
  if (rake < 0) warn('negativeRake', `${totalIn} in, ${totalOut} out`)

  const runs: Run[] = Array.from({ length: runCount }, (_, i) => ({
    board: boards[i] ?? boards[0] ?? [],
    winners:
      runWinners.get(i) ?? (runCount === 1 ? results.filter(r => r.won > 0).map(r => r.seat) : []),
  }))

  // Pokerlulu's summary row describes the same hand independently: where it says something the
  // log also says, the two must agree. (Its position labels are not compared: they follow a
  // naming of its own, see docs/hand-history-format.md.)
  const hero = results.find(r => r.seat === heroSeat)
  if (summary?.profit != null && hero && summary.profit !== hero.net) {
    warn('reportedMismatch', `profit: ours ${hero.net}, Pokerlulu ${summary.profit}`)
  }
  if (summary?.pot != null && summary.pot !== totalIn) {
    warn('reportedMismatch', `pot: ours ${totalIn}, Pokerlulu ${summary.pot}`)
  }
  if (summary?.runs != null && summary.runs !== runs.length) {
    warn('reportedMismatch', `runs: ours ${runs.length}, Pokerlulu ${summary.runs}`)
  }
  // Pokerlulu shows the first run's board.
  if (summary?.board && summary.board.join('') !== runs[0].board.join('')) {
    warn('reportedMismatch', `board: ours ${runs[0].board.join('')}, Pokerlulu ${summary.board.join('')}`)
  }

  const hand: HandHistory = {
    id,
    gameId: asStr(rawObj?.gameId) ?? summary?.gameId ?? '',
    tableIdx: tableIdx ?? summary?.tableIdx ?? 0,
    tableNo: summary?.tableNo ?? null,
    handNum: asNum(start.handNum) ?? summary?.handNum ?? 0,
    startedAt: startedAt ?? toEpochMs(rawObj?.at) ?? summary?.at ?? 0,
    gameMode: asNum(start.gameMode),
    bettingRule: asStr(start.bettingRule),
    sb,
    bb,
    bombPot,
    buttonSeat,
    heroSeat,
    players,
    posts,
    streets,
    runs,
    results,
    rake,
  }
  return { hand, warnings }
}

/** `board` is a list of runs, each a list of cards; older shapes may be a single flat list. */
function parseBoards(raw: unknown): Card[][] | null {
  if (!Array.isArray(raw)) return null
  if (raw.length === 0) return []
  if (raw.every(Array.isArray)) {
    const runs = raw.map(cardsFromLog)
    return runs.every(r => r !== null) ? (runs as Card[][]) : null
  }
  const single = cardsFromLog(raw)
  return single ? [single] : null
}

/**
 * Names every seat from the button, as described on {@link Position}.
 *
 * The blinds come from the log's own `sbIdx`/`bbIdx` rather than from seat arithmetic, so a dead
 * small blind or a player posting out of turn cannot shift everyone else's name.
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

export { STREETS }
