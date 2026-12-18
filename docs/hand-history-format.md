# Pokerlulu Craft hand history format (v2)

Every number Pokerlulu Craft reports is rebuilt from hands in this format. The TypeScript definition
is [`web/src/format/handHistory.ts`](../web/src/format/handHistory.ts); this page explains it, and
the text it is read from.

Hand histories are rebuilt from Pokerlulu's text every time it is loaded and are never saved. The
zips Pokerlulu gives you are the archive, so a parser fix later applies to every hand you kept.

## Source: Pokerlulu's zip export

Pokerlulu's hand history download is a zip, `PokerLulu_핸드히스토리_<YYMMDD>-<YYMMDD>.zip`, with one
UTF-8 text file per table session (`홀덤 1_261201_2100.txt`). A file holds that session's hands in
the order they were played, separated by blank lines. A hand reads like this (made-up amounts):

```text
PokerLulu Hand #1000000000000000001: Hold'em No Limit (50/100) - 2026/12/01 21:00:00 KST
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
...
*** SHOW DOWN ***
Player1: shows [7h 7s]
룰루짱: shows [Ac Ad]
룰루짱 collected 3,381 from pot
*** SUMMARY ***
Total pot 3,450 | Rake 69
Board [2c 5d 9h Js 3s]
Seat 1: Player1 (big blind) showed [7h 7s] and lost
Seat 2: 룰루짱 (button) showed [Ac Ad] and won (3,381)
Seat 3: Player3 (small blind) folded before Flop
```

- **The hero** is the one name the hand deals cards to. Every other player is named after their
  seat (`Player3` sits in seat 3), so opponents cannot be followed from hand to hand.
- **Names are matched against the seat list**, not by a pattern, so a Korean nickname, or one with
  spaces, colons or brackets, reads like any other.
- **Text must be valid UTF-8.** A file that is not (say, one re-saved in the old Korean Windows
  encoding) is reported, not read with broken characters.
- Since 2026-12-17 the summary can also hold `Jackpot contribution <n>` and
  `<name> won the <n> jackpot with four of a kind`.

Load the zip as downloaded, or the `.txt` files inside it, or several zips at once. A hand that
appears in more than one (zips overlapping in time) is counted once, by its hand id. If its copies
differ, it is left out for safety (see Checks below) and the import report says so.

### Left out

- **2-max tables.** A two-handed pot at a six-max table still counts.
- **Games other than no-limit hold'em**, which the parser has not been checked against.
- **Hands that fail a check**, for safety (see below).

Each is counted in the import report.

### Checks

The text states several totals that its lines also imply. Each pair is compared, and a mismatch is
reported with the hand rather than smoothed over.

| Check | Warning |
|---|---|
| Chips put in (blinds, posts and bets, less uncalled bets returned) = `Total pot` | `potMismatch` |
| Collected + `Rake` + `Jackpot contribution` = `Total pot` | `payoutMismatch` |
| Every summary seat line (blinds, button, folds, cards shown, amounts won) and the board agree with the hand | `summaryMismatch` |
| Every action's wording (`calls`, `raises <by> to <to>`, `and is all-in`) agrees with what its chips did | `actionMismatch` |
| Every line is understood | `unknownLine` |

A hand that fails any check, or cannot be read in full, is left out of every number, and the
import report says how many hands were left out and why. Ring game hands do not depend on each
other, so the rest still count exactly. The same goes for a hand that appears twice with different
text, since either copy could be the wrong one. The run-twice gap below is not a failure: it is
filled exactly, and the hand counts.

## Conventions

- **Chips** everywhere, as integers. `sb`/`bb` give the blind sizes of that hand; divide by `bb` for big blinds.
- **Seats** are the text's seat numbers, counted from 1.
- **Cards** are two characters: rank `23456789TJQKA` + suit `shdc` (`"As"`, `"Td"`).
- **Only cards a player at the table could see** are stored: the hero's own, and those shown at
  showdown. Mucked hands stay `null`.

## HandHistory

| Field | Meaning |
|---|---|
| `id` | Pokerlulu's hand number, as a string (it is wider than a JavaScript number); the de-duplication key |
| `startedAt` | Epoch ms of the hand's start (the header's Korean time) |
| `table`, `maxSeats` | Table name (`홀덤 1`) and size (6) |
| `source` | The text file it came from: one per table session |
| `sb`, `bb` | Blind sizes |
| `buttonSeat`, `heroSeat` | The button can be on an empty seat (a dead button) |
| `players[]` | Everyone dealt in: `seat`, `name`, `position`, `stack` (before any blind), `cards` |
| `posts[]` | Forced chips before any decision (see below) |
| `streets` | `{ preflop, flop, turn, river }`, each a list of actions in order |
| `board` | Community cards, as far as they were dealt. A hand run twice shows its first run only |
| `results[]` | Per player: `invested`, `returned`, `won`, `net`, `jackpot` |
| `rake` | The rake the text states |
| `jackpotFee` | The text's `Jackpot contribution`: chips the pot paid toward the jackpot, besides the rake |

### Positions

Named from the button, so a name means the same thing at any table size. The three seats before the
button are always `CO`, `HJ`, `LJ`. Any seats left after the big blind are `UTG`, `UTG+1`, `UTG+2`.
Six-handed is LJ–HJ–CO–BTN–SB–BB. Heads-up, the button posts the small blind and is `BTN`.

The blinds are the seats the hand names: whoever posted the small blind (none when it is dead), and
the seat the summary marks `(big blind)`.

### Posts

| `kind` | Meaning |
|---|---|
| `sb`, `bb` | The blinds |
| `post` | A player who paid a big blind to be dealt in at once instead of waiting for the big blind (live). The text writes it as a second `posts big blind`; the summary names the real big blind |

### Actions

`{ seat, kind, amount, total, allIn }`. `amount` is the chips added by this action. `total` is the
seat's contribution on this street afterwards (a raise is "to" `total`).

`kind` is one of `fold`, `check`, `call`, `bet` or `raise`. It is **derived from the chips**, and
the text's own word must agree:

- Nothing put in is a check.
- Matching the street's largest contribution (or less, all in) is a call.
- Exceeding it is a raise, or a bet if nothing had been put in on that street yet.

`allIn: true` marks a seat left with nothing behind.

### Results

`invested` counts blinds, posts and bets, minus `returned` (the uncalled part of a bet, given back).
`won` is what the seat collected, **after rake and jackpot fee**. `net = won − invested`.

`jackpot` is a jackpot paid to the seat for the hand it made. It is not part of `won` or `net`: it
does not come out of this pot, and the analysis keeps it out of every rate (see below).

## How the analysis counts rake and the jackpot

- **Rake and jackpot fee** come out of the pot. The hero pays them only out of pots the hero wins, in
  proportion to the share won. Both are already out of `net`; each is also totalled on its own.
  "Before rake" figures give the rake back, not the jackpot fee.
- **Jackpot payouts** land in the winner's stack but are a lottery prize, so they are counted on
  their own and kept out of net and bb/100.

## Observed on real data

Everything here was seen at regular no-limit hold'em tables. Pokerlulu has since replaced its
1억/2억 table with a 1500만/3000만 deep stack table (400 bb minimum buy-in), whose hands have not
been seen yet. If they are written differently, the checks will catch it, and those hands will be
left out and listed in the import report.

- Pokerlulu rakes 2% of the pot, rounded down to a whole chip and capped at 10 big blinds per hand
  (10M chips at 500k/1M). Pots that reach the flop are always raked. A hand that ends before the
  flop is raked only if a player who folded had put in more than the big blind (a 3-bet that takes
  down an open raise is raked; a walk, or an open raise everyone folds to, is not).
- Since 2026-12-17, pots of 10 bb or more also pay a jackpot fee (20M at 25M/50M), and
  `Total pot = collected + Rake + Jackpot contribution`. Jackpot payouts show up in the winner's
  next stack.
- **Run twice.** The text shows the first run's board only, and its `collected` lines already add
  up both runs. When a side pot has only one player left in it (everyone else in it folded, while a
  shorter all-in player is still in the main pot), the text leaves the second run's half of that
  side pot out: out of `Total pot`, out of the rake, and out of the winner's `collected` line. The
  chips are still paid, unraked. The parser credits that gap to the player alone in that pot and
  notes it in the import report (`unloggedPayout`). It is rare, and Pokerlulu's hand replay data
  left the same payouts out.
- **Voluntary shows are not in the text**: cards shown by a player who won without a showdown, or
  after folding, stay unknown. Every all-in that was run out shows its hands.
- At regular tables Pokerlulu tops stacks up between hands, so a seat's stack cannot be checked
  against its result in the previous hand.

The previous version of this format (v1) was read from Pokerlulu's internal hand replay data, which
a browser script downloaded one hand at a time. On more than ten thousand hands that both versions
read, every position, post, action, seat result, rake, board and all-in spot came out the same.
