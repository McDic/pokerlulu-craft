/**
 * Pokerlulu Craft's own hand history format.
 *
 * ## Why a format of our own
 *
 * Pokerlulu's zip export writes every hand as text, in the style of other poker sites' hand
 * histories: who sat where with how many chips, every post and action line by line, who collected
 * what, and a summary. Text is made for reading, not for adding up — a raise says what it was
 * raised *to*, the pot's rake and the jackpot fee sit on summary lines, and a payout can be missing
 * from the text (see the run-twice note in docs/hand-history-format.md).
 *
 * This format is shaped for analysis: one self-contained object per hand, chips everywhere, every
 * forced bet and every action spelled out, and the pot settled into what each seat put in and
 * took out. Its sums are checked against the totals the text states, so a parser bug shows up as
 * a warning instead of as a quietly wrong graph. Every number this tool reports is rebuilt from it;
 * Pokerlulu publishes no figure of its own to take instead.
 *
 * ## Units and conventions
 *
 * - Amounts are integer **chips**. `sb`/`bb` say what a blind was worth in this hand, so any amount
 *   can be read in big blinds by dividing by `bb`.
 * - Seats are the text's seat numbers, counted from 1. Every seat-indexed field uses them.
 * - Cards are two-character strings: rank `23456789TJQKA` + suit `shdc` (`"As"`, `"Td"`).
 * - Only cards a player at the table would see are stored: the hero's own hole cards, and cards
 *   others showed.
 * - Pokerlulu names every player but the hero by seat (`Player3` sits in seat 3), so an opponent
 *   cannot be followed from one hand to the next.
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
  /** The name the text gives: the hero's nickname, or `Player<seat>` for anyone else. */
  name: string
  position: Position | null
  /** Chips in front of the player when the hand started, before any blind. */
  stack: number
  /** Known hole cards: always the hero's, otherwise only if they were shown. */
  cards: Card[] | null
}

/**
 * Chips that went in before anyone acted.
 *
 * - `sb` / `bb`: the blinds.
 * - `post`: a player who sat down and paid a big blind to be dealt in immediately instead of
 *   waiting for the big blind to reach them. Live, like the big blind itself. The text writes it
 *   as a second "posts big blind"; its summary names the real big blind.
 */
export type PostKind = 'sb' | 'bb' | 'post'

export interface Post {
  seat: number
  kind: PostKind
  amount: number
}

/**
 * One voluntary decision.
 *
 * The kind is derived from the chips, not copied from the text: putting in nothing is a check,
 * matching the largest bet so far is a call, putting in more is a bet (nothing to match yet) or a
 * raise. The parser checks that the text's own word agrees.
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

/** How the hand settled for one seat. `net = won - invested`. */
export interface SeatResult {
  seat: number
  /** Blinds, posts and bets, minus any uncalled bet that came back. */
  invested: number
  /** The uncalled part of a bet, given back before showdown. Already excluded from `invested`. */
  returned: number
  /** Chips collected from the pot(s), after rake and jackpot fee. */
  won: number
  net: number
  /**
   * A jackpot paid to this seat for the hand it made. Not part of `won` or `net`: it does not come
   * out of this pot, and it is a lottery prize rather than a poker result.
   */
  jackpot: number
}

export interface HandHistory {
  /**
   * Pokerlulu's hand number. Unique across all hands, so it is the de-duplication key. Kept as a
   * string: it is wider than a JavaScript number can hold exactly.
   */
  id: string
  /** Epoch milliseconds of the hand's start, from its first line (Korean time). */
  startedAt: number
  /** The table's name, as Pokerlulu's lobby shows it (`홀덤 1`). */
  table: string
  /** The table's size: 6 for six-max. */
  maxSeats: number
  /** The text file the hand came from. Pokerlulu writes one per table session. */
  source: string
  sb: number
  bb: number
  /** The seat the button is on. It can be empty (a dead button), in which case nobody is BTN. */
  buttonSeat: number
  /** The seat of the account the export belongs to: the one the text deals cards to. */
  heroSeat: number
  /** Everyone dealt in, in seat order. */
  players: Player[]
  posts: Post[]
  streets: Record<Street, Action[]>
  /**
   * The community cards, as far as they were dealt. When a hand is run twice, Pokerlulu's text
   * shows the first run only.
   */
  board: Card[]
  results: SeatResult[]
  /** Pokerlulu's rake for this hand, as the text states it. */
  rake: number
  /** Chips the pot paid toward Pokerlulu's jackpot, besides the rake. */
  jackpotFee: number
}

/** A seat's player entry, or undefined. */
export function playerAt(hand: HandHistory, seat: number | null): Player | undefined {
  return seat === null ? undefined : hand.players.find(p => p.seat === seat)
}

/** A seat's result entry, or undefined. */
export function resultAt(hand: HandHistory, seat: number | null): SeatResult | undefined {
  return seat === null ? undefined : hand.results.find(r => r.seat === seat)
}

/**
 * Whether the hero saw a showdown: still in at the end, with at least one opponent. All-ins
 * that were run out count; a hand that ended with everyone else folding, or with the hero
 * folding, does not.
 */
export function wentToShowdown(hand: HandHistory): boolean {
  const folded = new Set<number>()
  for (const street of STREETS) for (const a of hand.streets[street]) if (a.kind === 'fold') folded.add(a.seat)
  if (folded.has(hand.heroSeat)) return false
  return hand.players.filter(p => !folded.has(p.seat)).length >= 2
}
