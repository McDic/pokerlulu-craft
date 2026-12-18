/**
 * Hands in Pokerlulu's zip text format, made up for tests. The hero is `룰루짱`, so every test that
 * uses them also reads Korean text; amounts are small and invented.
 */

/** Three-handed, raised preflop, called down; the hero wins at showdown and pays 2% rake. */
export const SHOWDOWN = `PokerLulu Hand #1000000000000000001: Hold'em No Limit (50/100) - 2026/12/01 21:00:00 KST
Table '홀덤 1' 6-max Seat #2 is the button
Seat 1: Player1 (10,000 in chips)
Seat 2: 룰루짱 (10,000 in chips)
Seat 3: Player3 (10,000 in chips)
Player3: posts small blind 50
Player1: posts big blind 100
*** HOLE CARDS ***
Dealt to 룰루짱 [Ac Ad]
룰루짱: raises 200 to 300
Player3: folds
Player1: calls 200
*** FLOP *** [2c 5d 9h]
Player1: checks
룰루짱: bets 400
Player1: calls 400
*** TURN *** [2c 5d 9h] [Js]
Player1: checks
룰루짱: checks
*** RIVER *** [2c 5d 9h Js] [3s]
Player1: bets 1,000
룰루짱: calls 1,000
*** SHOW DOWN ***
Player1: shows [7h 7s]
룰루짱: shows [Ac Ad]
룰루짱 collected 3,381 from pot
*** SUMMARY ***
Total pot 3,450 | Rake 69
Board [2c 5d 9h Js 3s]
Seat 1: Player1 (big blind) showed [7h 7s] and lost
Seat 2: 룰루짱 (button) showed [Ac Ad] and won (3,381)
Seat 3: Player3 (small blind) folded before Flop`

/**
 * A dead small blind, and a player who posts a big blind to come in: the summary names the real
 * big blind. The hero's raise takes it down; the uncalled part comes back, and no rake is taken.
 */
export const ENTRY_POST = `PokerLulu Hand #1000000000000000002: Hold'em No Limit (50/100) - 2026/12/01 21:01:00 KST
Table '홀덤 1' 6-max Seat #3 is the button
Seat 1: Player1 (8,300 in chips)
Seat 2: 룰루짱 (11,681 in chips)
Seat 3: Player3 (9,950 in chips)
Seat 5: Player5 (5,000 in chips)
Player5: posts big blind 100
Player1: posts big blind 100
*** HOLE CARDS ***
Dealt to 룰루짱 [Kh Qh]
Player1: checks
룰루짱: raises 200 to 300
Player3: folds
Player5: folds
Player1: folds
Uncalled bet (200) returned to 룰루짱
룰루짱 collected 300 from pot
*** SUMMARY ***
Total pot 300 | Rake 0
Seat 1: Player1 folded before Flop
Seat 2: 룰루짱 collected (300)
Seat 3: Player3 (button) folded before Flop (didn't bet)
Seat 5: Player5 (big blind) folded before Flop`

/** A hand at a 2-max table. Left out. */
export const TWO_MAX = `PokerLulu Hand #1000000000000000003: Hold'em No Limit (50/100) - 2026/12/01 21:02:00 KST
Table '홀덤 6' 2-max Seat #1 is the button
Seat 1: 룰루짱 (1,000,000 in chips)
Seat 2: Player2 (10,000 in chips)
룰루짱: posts small blind 50
Player2: posts big blind 100
*** HOLE CARDS ***
Dealt to 룰루짱 [3c 2s]
룰루짱: raises 999,900 to 1,000,000 and is all-in
룰루짱: folds
Player2 collected 980,098 from pot
*** SUMMARY ***
Total pot 1,000,100 | Rake 20,002
Seat 1: 룰루짱 (button) (small blind) folded before Flop
Seat 2: Player2 (big blind) collected (980,098)`

/** A pot that pays a jackpot fee besides the rake, won by the hero, who also hits the jackpot. */
export const JACKPOT = `PokerLulu Hand #1000000000000000004: Hold'em No Limit (50/100) - 2026/12/17 22:00:00 KST
Table '홀덤 2' 6-max Seat #1 is the button
Seat 1: Player1 (10,000 in chips)
Seat 2: Player2 (10,000 in chips)
Seat 3: 룰루짱 (10,000 in chips)
Player2: posts small blind 50
룰루짱: posts big blind 100
*** HOLE CARDS ***
Dealt to 룰루짱 [7c 7s]
Player1: raises 200 to 300
Player2: folds
룰루짱: calls 200
*** FLOP *** [7d 7h 2s]
룰루짱: checks
Player1: bets 300
룰루짱: calls 300
*** TURN *** [7d 7h 2s] [Kc]
룰루짱: bets 600
Player1: folds
Uncalled bet (600) returned to 룰루짱
룰루짱 collected 1,206 from pot
*** SUMMARY ***
Total pot 1,250 | Rake 25
Jackpot contribution 19
Board [7d 7h 2s Kc]
룰루짱 won the 50,000 jackpot with four of a kind
Seat 1: Player1 (button) folded on the Turn
Seat 2: Player2 (small blind) folded before Flop
Seat 3: 룰루짱 (big blind) collected (1,206)`

/**
 * Run twice, with a side pot nobody contested: Player1 is all in for less, Player3 folds the side
 * pot to the hero. The text leaves out the second run's half of that side pot (500).
 */
export const RUN_TWICE_SIDE_POT = `PokerLulu Hand #1000000000000000005: Hold'em No Limit (50/100) - 2026/12/02 20:00:00 KST
Table '홀덤 3' 6-max Seat #3 is the button
Seat 1: Player1 (500 in chips)
Seat 2: 룰루짱 (10,000 in chips)
Seat 3: Player3 (10,000 in chips)
Player1: posts small blind 50
룰루짱: posts big blind 100
*** HOLE CARDS ***
Dealt to 룰루짱 [Ah Kh]
Player3: raises 900 to 1,000
Player1: calls 450 and is all-in
룰루짱: calls 900
*** FLOP *** [2c 7d Ts]
룰루짱: bets 2,000
Player3: folds
Uncalled bet (2,000) returned to 룰루짱
*** TURN *** [2c 7d Ts] [Kd]
*** RIVER *** [2c 7d Ts Kd] [3h]
*** SHOW DOWN ***
Player1: shows [Qc Qd]
룰루짱: shows [Ah Kh]
Player1 collected 735 from pot
룰루짱 collected 1,225 from pot
*** SUMMARY ***
Total pot 2,000 | Rake 40
Board [2c 7d Ts Kd 3h]
Seat 1: Player1 (small blind) showed [Qc Qd] and won (735)
Seat 2: 룰루짱 (big blind) showed [Ah Kh] and won (1,225)
Seat 3: Player3 (button) folded on the Flop`

/** Hands as Pokerlulu writes a session file: separated by two blank lines, ending with them. */
export function sessionFile(...hands: string[]): string {
  return hands.join('\n\n\n') + '\n\n\n'
}
