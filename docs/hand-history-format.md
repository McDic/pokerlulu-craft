# Pokerlulu Craft hand history format (v1)

Every number Pokerlulu Craft reports is rebuilt from hands in this format, never taken from
Pokerlulu's own summaries. The TypeScript definition is
[`web/src/format/handHistory.ts`](../web/src/format/handHistory.ts); this page explains it.

Hand histories are rebuilt from Pokerlulu's original data every time it is loaded and are never
saved. What gets saved is that original data (see [Archive file](#archive-file)), so improving the
converter improves every hand ever archived.

## Archive file

`pokerlulu-craft-archive_<first day>_<last day>.json.gz`: gzipped JSON holding Pokerlulu's
responses verbatim, merged across every export loaded.

```jsonc
{
  "format": "pokerlulu-craft-archive",
  "version": 2,
  "createdAt": "2026-12-14T09:00:00.000Z",
  // Oldest first: each day's /user/hands/holdem/day/:day payload.
  "days": [{ "day": "2026-12-01", "data": { /* Pokerlulu's payload */ } }],
  // By hand id: each hand's /user/hands/ring/log/:id payload.
  "logs": { "123456": { /* Pokerlulu's payload */ } }
}
```

`days` and `logs` have the same shape as in the exporter's file, so both are read by the same
code. When the same data arrives twice:

- **Logs** are keyed by hand id. A hand's log never changes once the hand is over, so the first
  copy is kept.
- **Days** can change: an export taken during a day lists only the hands played so far. Of two
  copies of a day, the one listing more hands is kept.

Pokerlulu deletes ring-game hands after 30 days. Load each new export together with your archive and
press **Save archive** again.

Version 1 archives held converted hand histories instead of the original data. They are no longer
read; load the export files they were made from.

## In memory

Loading produces two lists, kept apart on purpose. **Hand histories** come from hands whose full
action log was downloaded. **Reported hands** are Pokerlulu's one-line summary of every hand it
listed, with or without a log. Reported hands are drawn as a reference line and compared against,
but never used to fill a gap in the rebuilt numbers.

## Conventions

- **Chips** everywhere, as integers. `sb`/`bb` give the blind sizes of that hand; divide by `bb` for big blinds.
- **Seats** are Pokerlulu's 0-based seat indices, used consistently in every field.
- **Cards** are two characters: rank `23456789TJQKA` + suit `shdc` (`"As"`, `"Td"`).
- **Only cards a player at the table could see** are stored: the hero's own, and those shown
  (at showdown or voluntarily). Mucked hands stay `null`.

## HandHistory

| Field | Meaning |
|---|---|
| `id` | Pokerlulu hand id; the de-duplication key |
| `gameId`, `tableIdx`, `tableNo` | Table identity; `tableNo` is the lobby number when known |
| `handNum` | Hand counter at that table |
| `startedAt` | Epoch ms of the first logged event |
| `gameMode` | Pokerlulu mode id: 2 ring, 5 squid game, 6 7-2 game |
| `bettingRule` | `"no-limit"` or `"aof"` (all-in or fold) |
| `sb`, `bb` | Blind sizes |
| `bombPot` | Bomb pot: everyone posted `bombpot`, no preflop betting |
| `buttonSeat`, `heroSeat` | `heroSeat` is `null` if the hero could not be identified |
| `players[]` | Everyone dealt in: `seat`, `uid`, `name`, `position`, `stack` (before any forced bet), `cards` |
| `posts[]` | Forced chips before any decision (see below) |
| `streets` | `{ preflop, flop, turn, river }`, each a list of actions in order |
| `runs[]` | One per board run: `{ board, winners }`. A hand run twice has two |
| `results[]` | Per player: `invested`, `returned`, `won`, `net` |
| `rake` | Chips the pot lost: Σ invested − Σ won |

### Positions

Named from the button, so a name means the same thing at any table size. The three seats before the
button are always `CO`, `HJ`, `LJ`. Any seats left after the big blind are `UTG`, `UTG+1`, `UTG+2`.
Six-handed is LJ–HJ–CO–BTN–SB–BB. Heads-up, the button posts the small blind and is `BTN`.

Pokerlulu's own labels (its day view, kept as `ReportedHand.position`) name the seats between the big
blind and the button the other way round. Six-handed, the first seat to act after the big blind is `CO`
there and the seat before the button `LJ`; heads-up, the button is `SB`. Checked on over ten thousand real hands: the
seat Pokerlulu calls `CO` at six-handed always acts first preflop. Pokerlulu Craft keeps the standard
names.

### Posts

| `kind` | Meaning |
|---|---|
| `ante` | Dead money |
| `sb`, `bb` | The blinds |
| `straddle` | A live blind larger than the big blind |
| `post` | A player who paid a big blind to be dealt in at once instead of waiting for the big blind (live) |
| `bombpot` | Each player's bomb-pot contribution |

### Actions

`{ seat, kind, amount, total, allIn }`. `amount` is the chips added by this action. `total` is the
seat's contribution on this street afterwards (a raise is "to" `total`).

`kind` is one of `fold`, `check`, `call`, `bet` or `raise`. It is **derived from the chips**, not
from Pokerlulu's label:

- Nothing put in is a check.
- Matching the street's largest contribution is a call.
- Exceeding it is a raise, or a bet if nothing had been put in on that street yet.

Pokerlulu labels every aggressive action `"raise"`, and an all-in may arrive as `"call"` or
`"raise"`. `allIn: true` marks a seat left with nothing behind.

### Results

`invested` counts antes, posts and bets, minus `returned` (the uncalled part of a bet, given back).
`won` is what the seat collected, **after rake**. `net = won − invested`.

Each hand is checked on import: for every seat, `net` must equal the final stack minus the starting
stack that Pokerlulu recorded. A mismatch is reported in the import report rather than hidden.

## ReportedHand

Pokerlulu's day view summarises every hand in one row, and so does this record. It is fetched with one
request per day rather than one per hand, so it exists for every hand long before the logs do. It
also expires after 30 days, which is why the archive keeps the day payloads it comes from.

| Field | Meaning |
|---|---|
| `id` | Same id as the hand history, when there is one |
| `at` | Epoch ms where Pokerlulu places the hand (its end) |
| `gameId`, `tableNo`, `handNum` | Table identity |
| `sb`, `bb` | Blind sizes |
| `position`, `hole` | The hero's position (Pokerlulu's label) and hole cards |
| `pot` | Pot before rake |
| `profit` | The hero's profit in chips, according to Pokerlulu |
| `ev`, `equity` | Pokerlulu's all-in EV and all-in equity |
| `runs` | Number of board runs |

## Observed on real data

- Pokerlulu rakes 2% of the pot, rounded down to a whole chip and capped at 10 big blinds per hand
  (10M chips at 500k/1M). Pots that reach the flop are always raked. A hand that ends before the
  flop is raked only if a player who folded had put in more than the big blind (a 3-bet that takes
  down an open raise is raked; a walk, or an open raise everyone folds to, is not). Checked on over
  ten thousand real hands, this rule accounts for the rake of every one except the run-twice side
  pots described below, whose second-run share is paid without rake.
- Pokerlulu's per-hand `profit` matches the rebuilt `net`: it already has rake deducted. Its `pot` (before
  rake), number of runs and first-run board match too; every import checks all four. Its hand
  replay, however, scales winners' amounts back up to the full pot, so the rake is never shown.
- In a hand run more than once, Pokerlulu's winner log can leave out a later run's share of a side pot
  that was won uncontested. The chips are still paid, with no rake taken: the final stack, and the next
  hand's starting stack, include them. The converter credits that amount from the stacks and notes it
  in the import report as a payout missing from the log. It was seen in both of the run-twice hands
  with a side pot among the first 11k hands.
