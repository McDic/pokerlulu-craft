/**
 * Pokerlulu's hand history text → {@link HandHistory}.
 *
 * ## The text
 *
 * Pokerlulu's zip export holds one `.txt` file per table session, its hands in the order they were
 * played, separated by blank lines. A hand reads:
 *
 *   PokerLulu Hand #<id>: Hold'em No Limit (<sb>/<bb>) - 2026/12/16 16:11:21 KST
 *   Table '홀덤 1' 6-max Seat #1 is the button
 *   Seat 1: <name> (<stack> in chips)                 everyone dealt in
 *   <name>: posts small blind <n>                     a second "posts big blind" is an entry post
 *   *** HOLE CARDS ***
 *   Dealt to <hero> [Ah 8s]
 *   <name>: folds | checks | calls <n> | bets <n> | raises <by> to <to>       [ and is all-in]
 *   *** FLOP *** [..]     *** TURN *** [...] [.]     *** RIVER *** [....] [.]
 *   Uncalled bet (<n>) returned to <name>
 *   *** SHOW DOWN ***
 *   <name>: shows [..]  |  <name>: mucks hand
 *   <name> collected <n> from pot                     after rake and jackpot fee
 *   *** SUMMARY ***
 *   Total pot <n> | Rake <n>
 *   Jackpot contribution <n>                          since 2026-12-17
 *   Board [.....]
 *   <name> won the <n> jackpot with four of a kind
 *   Seat 1: <name> (button) (small blind) folded before Flop | collected (<n>) | showed [..] and won (<n>) | …
 *
 * Every name but the hero's is `Player<seat>`. Names are found by matching the seat list rather
 * than by a pattern, so a nickname in Korean, or with spaces, colons or brackets, reads like any
 * other.
 *
 * ## Checks
 *
 * The text states several totals that its lines also imply, and each pair is compared:
 *
 * - the chips put in (blinds, posts and bets, less uncalled bets returned) against "Total pot";
 * - what was collected, plus the rake and the jackpot fee, against "Total pot";
 * - every summary seat line (blinds, button, folds, cards shown, amounts won) against the actions;
 * - every action's wording ("calls", "raises … to", "and is all-in") against what its chips did.
 *
 * A mismatch is reported with the hand rather than smoothed over. The one gap that is filled is a
 * known Pokerlulu omission, explained at {@link creditUnloggedPayout}.
 */

import { normalizeCard } from '../format/cards'
import type {
  Action,
  ActionKind,
  Card,
  HandHistory,
  Player,
  Post,
  PostKind,
  SeatResult,
  Street,
} from '../format/handHistory'
import { assignPositions } from './positions'
import type { ImportWarning, WarningCode } from './warnings'

/** Hands read but deliberately left out of every number. */
export type Exclusion =
  /** A 2-max table. A two-handed pot at a bigger table still counts. */
  | 'twoMaxTable'
  /** A game other than no-limit hold'em, which this parser has not been checked against. */
  | 'otherGame'

export interface ParsedHand {
  /** The hand's id, or null when even its first line could not be read. */
  id: string | null
  hand: HandHistory | null
  excluded: Exclusion | null
  warnings: ImportWarning[]
}

/** The only game the parser has been checked against, on real hands. */
export const SUPPORTED_GAME = "Hold'em No Limit"

/** Hours ahead of UTC, for the zones a header can name. Pokerlulu writes Korean time. */
const TIME_ZONES: Record<string, number> = { KST: 9, UTC: 0, GMT: 0 }

const HEADER =
  /^PokerLulu Hand #(\d+): (.+) \(([\d,]+)\/([\d,]+)\) - (\d{4})\/(\d{1,2})\/(\d{1,2}) (\d{1,2}):(\d{2}):(\d{2}) ([A-Z]+)$/
const TABLE = /^Table '(.*)' (\d+)-max Seat #(\d+) is the button$/
const SEAT = /^Seat (\d+): (.+) \(([\d,]+) in chips\)$/
const STREET_MARKER = /^\*\*\* (FLOP|TURN|RIVER) \*\*\* (.*)$/
const DEALT = /^Dealt to (.+) \[([^\]]*)\]$/
const UNCALLED = /^Uncalled bet \(([\d,]+)\) returned to (.+)$/
const ALL_IN = ' and is all-in'

const MARKER_STREET: Record<string, Street> = { FLOP: 'flop', TURN: 'turn', RIVER: 'river' }
/** Cards on the board once each street is dealt. */
const BOARD_SIZE: Record<Street, number> = { preflop: 0, flop: 3, turn: 4, river: 5 }
/** The summary's names for the street a seat folded on. */
const FOLDED_ON: Record<string, Street> = { Flop: 'flop', Turn: 'turn', River: 'river' }

/** `1,000,000` → 1000000. */
function chips(text: string): number {
  return Number(text.replace(/,/g, ''))
}

/** `Ah 8s` → `['Ah', '8s']`; null if any of it is not a card. */
function parseCards(text: string): Card[] | null {
  const parts = text.trim().split(/\s+/).filter(Boolean)
  const cards = parts.map(normalizeCard)
  return cards.every(c => c !== null) ? (cards as Card[]) : null
}

/**
 * The hands in one file's text, each as one string of lines. A hand starts at its header line and
 * runs to the next; blank lines between hands are dropped. `stray` counts non-blank lines before
 * the first hand.
 */
export function splitHands(text: string): { blocks: string[]; stray: number } {
  const lines = text.replace(/^\uFEFF/, '').split(/\r\n|\r|\n/)
  const blocks: string[] = []
  let current: string[] | null = null
  let stray = 0
  const close = () => {
    if (!current) return
    while (current.length > 0 && current[current.length - 1].trim() === '') current.pop()
    blocks.push(current.join('\n'))
  }
  for (const line of lines) {
    if (line.startsWith('PokerLulu Hand #')) {
      close()
      current = [line]
    } else if (current) current.push(line)
    else if (line.trim() !== '') stray++
  }
  close()
  return { blocks, stray }
}

/** What a summary seat line says about one seat. */
interface SummarySeat {
  labels: Set<string>
  /** The street the seat folded on, if it did. */
  folded: Street | null
  shown: Card[] | null
  /** Chips collected, as the summary states them (0 for a loss, a muck or a fold). */
  won: number
}

/** Reads one hand. `source` is the file it came from, for the hand and its warnings. */
export function parseHand(block: string, source: string): ParsedHand {
  const lines = block.split('\n').map(l => l.trimEnd())
  const header = HEADER.exec(lines[0] ?? '')
  if (!header) {
    return {
      id: null,
      hand: null,
      excluded: null,
      warnings: [{ code: 'handUnreadable', file: source, detail: `first line: ${lines[0] ?? ''}` }],
    }
  }
  const id = header[1]
  const warnings: ImportWarning[] = []
  const warn = (code: WarningCode, detail?: string) => warnings.push({ code, file: source, handId: id, detail })
  const unreadable = (detail: string): ParsedHand => {
    warn('handUnreadable', detail)
    return { id, hand: null, excluded: null, warnings }
  }

  const table = TABLE.exec(lines[1] ?? '')
  if (!table) return unreadable(`second line: ${lines[1] ?? ''}`)
  const maxSeats = Number(table[2])
  if (maxSeats === 2) return { id, hand: null, excluded: 'twoMaxTable', warnings }
  const game = header[2]
  if (game !== SUPPORTED_GAME) {
    warn('otherGame', game)
    return { id, hand: null, excluded: 'otherGame', warnings }
  }

  const offset = TIME_ZONES[header[11]]
  if (offset === undefined) return unreadable(`time zone ${header[11]}`)
  const [year, month, day, hour, minute, second] = header.slice(5, 11).map(Number)
  const startedAt = Date.UTC(year, month - 1, day, hour - offset, minute, second)
  const sb = chips(header[3])
  const bb = chips(header[4])
  const buttonSeat = Number(table[3])

  // ---- Seats --------------------------------------------------------------------------------
  const players: Player[] = []
  let i = 2
  for (; i < lines.length; i++) {
    const m = SEAT.exec(lines[i])
    if (!m) break
    players.push({ seat: Number(m[1]), name: m[2], position: null, stack: chips(m[3]), cards: null })
  }
  if (players.length === 0) return unreadable('no seats')
  const seatOf = new Map(players.map(p => [p.name, p.seat]))
  if (seatOf.size !== players.length) return unreadable('two seats share a name')
  if (new Set(players.map(p => p.seat)).size !== players.length) return unreadable('a seat is listed twice')
  // Longest first, so a name that starts with another name is never cut short.
  const names = [...seatOf.keys()].sort((a, b) => b.length - a.length)
  const actor = (line: string, separator: string): [number, string] | null => {
    for (const name of names) {
      if (line.startsWith(name + separator)) return [seatOf.get(name)!, line.slice(name.length + separator.length)]
    }
    return null
  }

  const summaryAt = lines.indexOf('*** SUMMARY ***', i)
  if (summaryAt < 0) return unreadable('no summary')
  const body = lines.slice(i, summaryAt)

  // ---- Summary, read first: it names the big blind among several "posts big blind" -----------
  let totalPot: number | null = null
  let rake: number | null = null
  let jackpotFee = 0
  let summaryBoard: Card[] | null = null
  const jackpots = new Map<number, number>()
  const summarySeats = new Map<number, SummarySeat>()
  for (const line of lines.slice(summaryAt + 1)) {
    if (line === '') continue
    let m: RegExpExecArray | null
    if ((m = /^Total pot ([\d,]+) \| Rake ([\d,]+)$/.exec(line))) {
      totalPot = chips(m[1])
      rake = chips(m[2])
    } else if ((m = /^Jackpot contribution ([\d,]+)$/.exec(line))) {
      jackpotFee += chips(m[1])
    } else if ((m = /^Board \[([^\]]*)\]$/.exec(line))) {
      summaryBoard = parseCards(m[1])
      if (!summaryBoard) warn('unknownLine', line)
    } else if ((m = /^Seat (\d+): (.*)$/.exec(line))) {
      const seat = Number(m[1])
      const name = players.find(p => p.seat === seat)?.name
      const parsed = name !== undefined && m[2].startsWith(name) ? readSummarySeat(m[2].slice(name.length)) : null
      if (parsed) summarySeats.set(seat, parsed)
      else warn('unknownLine', line)
    } else {
      const won = actor(line, ' won the ')
      const amount = won && /^([\d,]+) jackpot with .+$/.exec(won[1])
      if (won && amount) jackpots.set(won[0], (jackpots.get(won[0]) ?? 0) + chips(amount[1]))
      else warn('unknownLine', line)
    }
  }
  if (totalPot === null || rake === null) return unreadable('no "Total pot … | Rake …" line')
  const labelled = (label: string) => [...summarySeats].filter(([, s]) => s.labels.has(label)).map(([seat]) => seat)
  const bbLabel = labelled('big blind')
  const sbLabel = labelled('small blind')
  const buttonLabel = labelled('button')

  // ---- The hand, line by line ---------------------------------------------------------------
  const seats = players.map(p => p.seat)
  const invested = new Map<number, number>(seats.map(s => [s, 0]))
  const returned = new Map<number, number>(seats.map(s => [s, 0]))
  const won = new Map<number, number>(seats.map(s => [s, 0]))
  const behind = new Map<number, number>(players.map(p => [p.seat, p.stack]))
  /** This street's contribution per seat: what a call has to match. */
  let streetBet = new Map<number, number>()
  /** The largest contribution on this street. Preflop, at least the big blind. */
  let toMatch = bb
  let street: Street = 'preflop'
  const streets: Record<Street, Action[]> = { preflop: [], flop: [], turn: [], river: [] }
  const posts: Post[] = []
  let board: Card[] = []
  let heroSeat: number | null = null
  let heroCards: Card[] | null = null
  const shown = new Map<number, Card[]>()
  const foldedOn = new Map<number, Street>()
  let collected = 0

  const nameOf = (seat: number) => players.find(p => p.seat === seat)?.name ?? `seat ${seat}`
  const put = (seat: number, amount: number) => {
    invested.set(seat, (invested.get(seat) ?? 0) + amount)
    behind.set(seat, (behind.get(seat) ?? 0) - amount)
    if ((behind.get(seat) ?? 0) < 0) warn('actionMismatch', `${nameOf(seat)} puts in more than the stack`)
  }
  const checkAllIn = (seat: number, said: boolean, line: string) => {
    if (said !== (behind.get(seat) === 0)) {
      warn('actionMismatch', `${said ? 'says all-in with chips behind' : 'no chips behind, not called all-in'}: ${line}`)
    }
  }

  for (const line of body) {
    if (line === '' || line === '*** HOLE CARDS ***' || line === '*** SHOW DOWN ***') continue
    let m: RegExpExecArray | null

    if ((m = STREET_MARKER.exec(line))) {
      const next = MARKER_STREET[m[1]]
      const groups = [...m[2].matchAll(/\[([^\]]*)\]/g)].map(g => parseCards(g[1]))
      const cards = groups.every(g => g !== null) ? (groups as Card[][]).flat() : null
      if (!cards || cards.length !== BOARD_SIZE[next] || board.some((c, k) => cards[k] !== c)) {
        warn('unknownLine', line)
      }
      if (cards) board = cards
      street = next
      streetBet = new Map()
      toMatch = 0
      continue
    }
    if ((m = DEALT.exec(line))) {
      const seat = seatOf.get(m[1])
      const cards = parseCards(m[2])
      if (seat === undefined || !cards || heroSeat !== null) warn('unknownLine', line)
      else {
        heroSeat = seat
        heroCards = cards
      }
      continue
    }
    if ((m = UNCALLED.exec(line))) {
      const seat = seatOf.get(m[2])
      if (seat === undefined) {
        warn('unknownLine', line)
        continue
      }
      const amount = chips(m[1])
      invested.set(seat, (invested.get(seat) ?? 0) - amount)
      returned.set(seat, (returned.get(seat) ?? 0) + amount)
      behind.set(seat, (behind.get(seat) ?? 0) + amount)
      streetBet.set(seat, (streetBet.get(seat) ?? 0) - amount)
      continue
    }
    const collect = actor(line, ' collected ')
    if (collect && (m = /^([\d,]+) from .+$/.exec(collect[1]))) {
      won.set(collect[0], (won.get(collect[0]) ?? 0) + chips(m[1]))
      collected += chips(m[1])
      continue
    }
    const said = actor(line, ': ')
    if (!said) {
      warn('unknownLine', line)
      continue
    }
    const [seat] = said
    let text = said[1]
    const allInSaid = text.endsWith(ALL_IN)
    if (allInSaid) text = text.slice(0, -ALL_IN.length)

    if ((m = /^posts (small blind|big blind) ([\d,]+)$/.exec(text))) {
      const amount = chips(m[2])
      let kind: PostKind
      if (m[1] === 'small blind') kind = 'sb'
      else if (bbLabel.length > 0) kind = bbLabel.includes(seat) ? 'bb' : 'post'
      else kind = posts.some(p => p.kind === 'bb') ? 'post' : 'bb'
      posts.push({ seat, kind, amount })
      put(seat, amount)
      streetBet.set(seat, (streetBet.get(seat) ?? 0) + amount)
      toMatch = Math.max(toMatch, streetBet.get(seat) ?? 0)
      checkAllIn(seat, allInSaid, line)
      continue
    }
    if ((m = /^shows \[([^\]]*)\]$/.exec(text))) {
      const cards = parseCards(m[1])
      if (cards) shown.set(seat, cards)
      else warn('unknownLine', line)
      continue
    }
    if (text === 'mucks hand') continue

    let word: ActionKind
    let amount = 0
    if (text === 'folds') word = 'fold'
    else if (text === 'checks') word = 'check'
    else if ((m = /^calls ([\d,]+)$/.exec(text))) {
      word = 'call'
      amount = chips(m[1])
    } else if ((m = /^bets ([\d,]+)$/.exec(text))) {
      word = 'bet'
      amount = chips(m[1])
    } else if ((m = /^raises ([\d,]+) to ([\d,]+)$/.exec(text))) {
      word = 'raise'
      const to = chips(m[2])
      amount = to - (streetBet.get(seat) ?? 0)
      // "raises <by> to <to>": <by> is how far <to> goes past the bet it raises.
      if (chips(m[1]) !== to - toMatch) warn('actionMismatch', `raise size: ${line}`)
    } else {
      warn('unknownLine', line)
      continue
    }

    const total = (streetBet.get(seat) ?? 0) + amount
    let kind: ActionKind
    if (word === 'fold') kind = 'fold'
    else if (amount === 0) kind = 'check'
    else if (total <= toMatch) kind = 'call'
    else kind = toMatch === 0 ? 'bet' : 'raise'
    if (kind !== word) warn('actionMismatch', `the chips make it a ${kind}: ${line}`)

    if (kind === 'fold') foldedOn.set(seat, street)
    if (amount > 0) put(seat, amount)
    streetBet.set(seat, total)
    toMatch = Math.max(toMatch, total)
    const allIn = kind !== 'fold' && (behind.get(seat) ?? 0) <= 0
    if (kind !== 'fold') checkAllIn(seat, allInSaid, line)
    streets[street].push({ seat, kind, amount, total, allIn })
  }

  if (heroSeat === null) {
    warn('heroNotFound')
    return { id, hand: null, excluded: null, warnings }
  }

  // ---- The summary against the hand ---------------------------------------------------------
  const sbPosters = posts.filter(p => p.kind === 'sb').map(p => p.seat)
  const bbSeat = bbLabel[0] ?? posts.find(p => p.kind === 'bb')?.seat ?? null
  const sbSeat = sbPosters[0] ?? null
  const off: string[] = []
  if (sbLabel.join() !== sbPosters.join()) off.push(`small blind: summary ${sbLabel}, posted by ${sbPosters}`)
  if (bbLabel.length !== 1 || !posts.some(p => p.kind === 'bb' && p.seat === bbLabel[0])) {
    off.push(`big blind: summary ${bbLabel}`)
  }
  // The button can sit on an empty seat (a dead button); then the summary names nobody.
  const buttonSeated = players.some(p => p.seat === buttonSeat)
  if (buttonLabel.join() !== (buttonSeated ? String(buttonSeat) : '')) off.push(`button: summary ${buttonLabel}`)
  for (const p of players) {
    const s = summarySeats.get(p.seat)
    if (!s) {
      off.push(`no summary line for seat ${p.seat}`)
      continue
    }
    if (s.folded !== (foldedOn.get(p.seat) ?? null)) off.push(`seat ${p.seat} folded: summary ${s.folded}`)
    if (s.won !== (won.get(p.seat) ?? 0)) off.push(`seat ${p.seat} won: summary ${s.won}, ours ${won.get(p.seat)}`)
    if (s.shown) {
      const own = shown.get(p.seat)
      if (own && own.join() !== s.shown.join()) off.push(`seat ${p.seat} showed: summary ${s.shown.join(' ')}`)
      if (!own) shown.set(p.seat, s.shown)
    }
  }
  if ((summaryBoard ?? []).join() !== board.join()) off.push(`board: summary ${(summaryBoard ?? []).join(' ')}`)
  if (off.length > 0) warn('summaryMismatch', off.join('; '))

  // ---- Settlement ---------------------------------------------------------------------------
  const putIn = seats.reduce((s, seat) => s + (invested.get(seat) ?? 0), 0)
  if (putIn > totalPot) {
    const credited = creditUnloggedPayout(putIn - totalPot, invested, new Set(foldedOn.keys()))
    if (credited) {
      won.set(credited.seat, (won.get(credited.seat) ?? 0) + credited.amount)
      warn('unloggedPayout', `${nameOf(credited.seat)}: ${credited.amount} paid but not in the text`)
    } else warn('potMismatch', `put in ${putIn}, total pot ${totalPot}`)
  } else if (putIn < totalPot) warn('potMismatch', `put in ${putIn}, total pot ${totalPot}`)
  if (collected + rake + jackpotFee !== totalPot) {
    warn('payoutMismatch', `collected ${collected} + rake ${rake} + jackpot ${jackpotFee}, total pot ${totalPot}`)
  }

  for (const p of players) p.cards = p.seat === heroSeat ? heroCards : (shown.get(p.seat) ?? null)
  players.sort((a, b) => a.seat - b.seat)
  assignPositions(players, buttonSeat, sbSeat, bbSeat)
  const order: PostKind[] = ['sb', 'bb', 'post']
  posts.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || a.seat - b.seat)

  const results: SeatResult[] = players.map(p => {
    const inv = invested.get(p.seat) ?? 0
    const w = won.get(p.seat) ?? 0
    return {
      seat: p.seat,
      invested: inv,
      returned: returned.get(p.seat) ?? 0,
      won: w,
      net: w - inv,
      jackpot: jackpots.get(p.seat) ?? 0,
    }
  })

  return {
    id,
    hand: {
      id,
      startedAt,
      table: table[1],
      maxSeats,
      source,
      sb,
      bb,
      buttonSeat,
      heroSeat,
      players,
      posts,
      streets,
      board,
      results,
      rake,
      jackpotFee,
    },
    excluded: null,
    warnings,
  }
}

/** A summary seat line after the name: ` (button) (small blind) folded before Flop` and the like. */
function readSummarySeat(rest: string): SummarySeat | null {
  const labels = new Set<string>()
  let m: RegExpExecArray | null
  while ((m = /^ \((button|small blind|big blind)\)/.exec(rest))) {
    labels.add(m[1])
    rest = rest.slice(m[0].length)
  }
  const seat: SummarySeat = { labels, folded: null, shown: null, won: 0 }
  if (/^ folded before Flop( \(didn't bet\))?$/.test(rest)) seat.folded = 'preflop'
  else if ((m = /^ folded on the (Flop|Turn|River)$/.exec(rest))) seat.folded = FOLDED_ON[m[1]]
  else if ((m = /^ collected \(([\d,]+)\)$/.exec(rest))) seat.won = chips(m[1])
  else if ((m = /^ showed \[([^\]]*)\] and (won \(([\d,]+)\)|lost)$/.exec(rest))) {
    seat.shown = parseCards(m[1])
    if (!seat.shown) return null
    seat.won = m[3] ? chips(m[3]) : 0
  } else if (rest !== ' mucked') return null
  return seat
}

/**
 * Chips that were paid out but that the text does not mention.
 *
 * When a hand is run twice and a side pot has only one player left in it (everyone else in that
 * pot folded, while a shorter all-in player is still in the main pot), Pokerlulu's text leaves the
 * second run's half of that side pot out: out of "Total pot", out of the rake, and out of the
 * winner's "collected" line. The chips are still paid, unraked, and the player's next stack
 * includes them. Pokerlulu's hand replay data, which this tool read before the zip export existed,
 * left them out the same way.
 *
 * So when more chips went in than "Total pot" accounts for, and the pots rebuilt from what each
 * seat put in have one that a single player still in the hand was alone in, at least that large,
 * the gap is credited to that player. Anything else is left as a pot mismatch.
 */
export function creditUnloggedPayout(
  gap: number,
  invested: ReadonlyMap<number, number>,
  folded: ReadonlySet<number>
): { seat: number; amount: number } | null {
  const live = [...invested.keys()].filter(s => !folded.has(s))
  const levels = [...new Set(live.map(s => invested.get(s) ?? 0))].sort((a, b) => a - b)
  let previous = 0
  let alone: { seat: number; pot: number } | null = null
  for (const level of levels) {
    let pot = 0
    for (const amount of invested.values()) pot += Math.min(amount, level) - Math.min(amount, previous)
    const eligible = live.filter(s => (invested.get(s) ?? 0) >= level)
    if (eligible.length === 1 && pot > 0) alone = { seat: eligible[0], pot }
    previous = level
  }
  return alone && gap <= alone.pot ? { seat: alone.seat, amount: gap } : null
}
