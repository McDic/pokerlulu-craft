/**
 * Pokerlulu Craft's own hand history format.
 *
 * ## Why a format of our own
 *
 * Pokerlulu publishes two things per hand: a *summary* row (hole cards, position, profit, EV —
 * numbers the site computed) and the raw *action log* the table server recorded. Every number this
 * tool reports is rebuilt from the log, never taken from the summary, for the same reason
 * Pokercraft's graphs cannot be trusted at face value: a site that computes your "profit" decides
 * what counts, and GGPoker's Pokercraft quietly leaves rake out of it. Pokerlulu's own hand replay
 * does the same — when a pot was raked it scales the winners' amounts back up to the full pot
 * before showing them.
 *
 * The raw log is shaped for the table client (columnar seats, per-street contribution arrays,
 * labels that need context to read — a "call" of zero chips is a check). This format is shaped for
 * analysis: one self-contained object per hand, chips everywhere, every forced bet and every action
 * spelled out, and the pot settled into what each seat put in and took out. Its sums are checked
 * against the starting and final stacks the log also records, so a converter bug shows up as a
 * warning instead of as a quietly wrong graph.
 *
 * ## Units and conventions
 *
 * - Amounts are integer **chips**. `sb`/`bb` say what a blind was worth in this hand, so any amount
 *   can be read in big blinds by dividing by `bb`.
 * - Seats are Pokerlulu's seat indices (0-based). Every seat-indexed field uses the same numbering.
 * - Cards are two-character strings: rank `23456789TJQKA` + suit `shdc` (`"As"`, `"Td"`).
 * - Only cards a player at the table would legitimately see are stored: the hero's own hole cards,
 *   and cards others showed. Mucked hands stay unknown even if the raw log happened to carry them.
 */

export type Card = string

export const STREETS = ['preflop', 'flop', 'turn', 'river'] as const
export type Street = (typeof STREETS)[number]

/**
 * A seat's table position for this hand.
 *
 * Named from the button, so the same name means the same thing at any table size: the three seats
 * before the button are always CO, HJ, LJ, and whatever seats remain after the big blind are UTG,
 * UTG+1, UTG+2. Six-handed is therefore LJ-HJ-CO-BTN-SB-BB, nine-handed adds UTG through UTG+2.
 * Heads-up, the button posts the small blind and is called BTN.
 */
export type Position = 'UTG' | 'UTG+1' | 'UTG+2' | 'LJ' | 'HJ' | 'CO' | 'BTN' | 'SB' | 'BB'

export interface Player {
  seat: number
  /** Pokerlulu user id. Stable across hands, unlike `name`. */
  uid: string
  /** Nickname shown at the table when this hand was played. */
  name: string
  position: Position | null
  /** Chips in front of the player when the hand started, before any ante or blind. */
  stack: number
  /** Known hole cards: always the hero's, otherwise only if they were shown. */
  cards: Card[] | null
}

/**
 * Chips that went in before anyone acted.
 *
 * - `ante`: dead money, not part of anyone's bet.
 * - `sb` / `bb`: the blinds.
 * - `straddle`: a live blind bigger than the big blind.
 * - `post`: a player who sat down and paid a big blind to be dealt in immediately instead of
 *   waiting for the big blind to reach them. Live, like the big blind itself.
 * - `bombpot`: everyone's forced contribution to a bomb pot; there is no preflop betting after it.
 */
export type PostKind = 'ante' | 'sb' | 'bb' | 'straddle' | 'post' | 'bombpot'

export interface Post {
  seat: number
  kind: PostKind
  amount: number
}

/**
 * One voluntary decision.
 *
 * The kind is derived from the chips, not from Pokerlulu's label: putting in nothing is a check,
 * matching the largest bet so far is a call, putting in more is a bet (nothing to match yet) or a
 * raise. That is what makes an all-in readable — Pokerlulu records an all-in as a "call" or a
 * "raise" depending on the client that sent it, and `allIn` carries the rest.
 */
export type ActionKind = 'fold' | 'check' | 'call' | 'bet' | 'raise'

export interface Action {
  seat: number
  kind: ActionKind
  /** Chips added by this action. 0 for fold and check. */
  amount: number
  /** The seat's total contribution on this street after the action ("raise *to*"). */
  total: number
  /** The seat has no chips behind after this action. */
  allIn: boolean
}

/**
 * One run of the board. A hand that was run twice has two, sharing the cards dealt before the
 * all-in; a hand that ended before the flop has one, with an empty board.
 */
export interface Run {
  board: Card[]
  /** Seats that won (a share of) this run's pot. */
  winners: number[]
}

/** How the hand settled for one seat. `net = won - invested`. */
export interface SeatResult {
  seat: number
  /** Antes, blinds, posts and bets, minus any uncalled bet that came back. */
  invested: number
  /** The uncalled part of a bet, given back before showdown. Already excluded from `invested`. */
  returned: number
  /** Chips collected from the pot(s), after rake. */
  won: number
  net: number
}

export interface HandHistory {
  /** Pokerlulu's hand id. Unique across all hands, so it is the de-duplication key. */
  id: string
  gameId: string
  tableIdx: number
  /** The table number shown in the lobby, when known. */
  tableNo: number | null
  /** The hand counter within this table. */
  handNum: number
  /** Epoch milliseconds of the hand's first logged event. */
  startedAt: number
  /** Pokerlulu's game mode id (2 = ring; 5 = squid game; 6 = 7-2 game). */
  gameMode: number | null
  /** `"no-limit"` or `"aof"` (all-in or fold). */
  bettingRule: string | null
  sb: number
  bb: number
  bombPot: boolean
  buttonSeat: number
  /** The seat of the account this hand history belongs to; null if it could not be identified. */
  heroSeat: number | null
  /** Everyone dealt in, in seat order. */
  players: Player[]
  posts: Post[]
  streets: Record<Street, Action[]>
  runs: Run[]
  results: SeatResult[]
  /** Chips taken out of the pot: everything invested minus everything won. */
  rake: number
}

/**
 * Pokerlulu's own one-line summary of a hand, from its day view.
 *
 * Kept *beside* the hand histories, never inside them, and never an input to a rebuilt number: it
 * is Pokerlulu's figure, shown as a reference line and compared against. It exists for every hand,
 * including those whose action log has not been (or can no longer be) downloaded, and it expires
 * with the rest of Pokerlulu's history after 30 days — so the archive keeps the day payloads it
 * is read from.
 */
export interface ReportedHand {
  id: string
  /** Epoch milliseconds where Pokerlulu's day view places the hand (when it ended). */
  at: number
  gameId: string | null
  tableNo: number | null
  handNum: number | null
  sb: number
  bb: number
  position: string | null
  hole: Card[] | null
  /** Total pot before rake, as Pokerlulu reports it. */
  pot: number | null
  /** The hero's profit in chips, as Pokerlulu reports it. */
  profit: number
  /** All-in-adjusted profit in chips, as Pokerlulu reports it. */
  ev: number | null
  /** The hero's all-in equity, as Pokerlulu reports it, for hands with an all-in. */
  equity: number | null
  runs: number
}

/** A seat's player entry, or undefined. */
export function playerAt(hand: HandHistory, seat: number | null): Player | undefined {
  return seat === null ? undefined : hand.players.find(p => p.seat === seat)
}

/** A seat's result entry, or undefined. */
export function resultAt(hand: HandHistory, seat: number | null): SeatResult | undefined {
  return seat === null ? undefined : hand.results.find(r => r.seat === seat)
}
