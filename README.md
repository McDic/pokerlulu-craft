# Pokerlulu Craft

A local analysis tool for your [Pokerlulu](https://pokerlulu.com) **Ring Game** hand history,
in the spirit of [Pokercraft Local](https://github.com/McDic/pokercraft-local).

Every number is rebuilt from individual hands: each pot is settled seat by seat and checked against
the stacks Pokerlulu recorded. Rake is shown, not hidden. Everything runs in your browser; your
hands are never uploaded.

**Open it at <https://lulucraft.mcdic.net>.**

## Features

- **Reads Pokerlulu's own hand history download**: the zip as it comes
  (`PokerLulu_핸드히스토리_….zip`), or the `.txt` files inside it. Load several at once; a hand in
  more than one is counted once. Korean table names, file names and nicknames are read as UTF-8.
- **Own hand history format** ([spec](docs/hand-history-format.md)): stakes, seats and positions,
  stacks, posts (blinds, entry posts), every action by street, the board, and settlement with rake
  and jackpot fee. Every hand is checked against the totals its text states. A hand that does not
  add up is left out of every number and listed in the import report; ring game hands are
  independent, so the rest still count.
- **2-max tables are left out.** Two-handed pots at bigger tables still count.
- **Profit graph**: cumulative result in bb or chips. The rake view adds a before-rake line. The
  showdown view splits the result into hands taken to showdown and the rest. The by-street view
  splits that rest by the street each hand ended on (blinds given up and walks apart from the
  hands you played preflop), with a table of each street's folds and uncontested wins. The all-in EV view
  replaces every all-in with its expected value: exact equity over every runout (main and side pots
  settled separately, using only the cards that were shown), worked out in the browser with
  [Pokercraft Local](https://github.com/McDic/pokercraft-local)'s poker core compiled to
  WebAssembly.
- **Results breakdown**: win rate and rake paid by position, stake, pot size, day, hour,
  starting-hand class (Pokercraft Local's 15 classes), pot type or flop position, with 95%
  confidence intervals and a table view. Every hand is counted in big blinds at its own stake, so a big stake never outweighs a
  small one.
- **Preflop**: VPIP, PFR, RFI, 3-bet and fold to 3-bet by position, each with its number of chances,
  and a 13×13 starting-hand grid of how often each hand was played, raised or opened, by position.
  Both can be narrowed to one table size (six players down to heads-up).
- **Postflop**: WTSD, W$SD and WWSF over every flop you saw, and by pot type (limped,
  single-raised, 3-bet, 4-bet or more), flop position (heads-up in or out of position, multiway,
  all in preflop) and preflop role, each rate with its number of chances. The same table-size
  filter as Preflop.
- **All-in equity**: every all-in that was run out with every hand shown, in 5% bands of your
  equity when the money went in, won, split or lost (a hand run twice and won once is a split):
  how many fell in each band, and how each band's results compare with what its equity promised.
  Pokercraft Local's luck score sums it up: how far your all-ins ran from your equity, in standard
  deviations, with the range it sits in (ties between possible results counted for you or against
  you). It shares its equity calculation with the profit graph's all-in EV view, so whichever you open
  first does the work.
- **Headline numbers**: hands, net, bb/100, rake paid, bb/100 before rake. The jackpot fee counts
  as a cost and is shown on its own; jackpots won are shown on their own and kept out of net and
  bb/100.

## Use it

1. On Pokerlulu, download your ring game hand history. You get a zip,
   `PokerLulu_핸드히스토리_<from>-<to>.zip`.
2. Open [the web app](https://lulucraft.mcdic.net) and drop the zip in.

**Keep every zip.** Pokerlulu keeps ring game hands for 30 days only, and the web app stores
nothing between visits. Download a new zip every few weeks, and next time drop all of them in
together: hands that appear in more than one are counted once.

To run it locally (needs Node 24, and Rust with the `wasm32-unknown-unknown` target and
[wasm-pack](https://rustwasm.github.io/wasm-pack/installer/) for the equity module):

```bash
git submodule update --init   # Pokercraft Local, for its poker core
./scripts/build-wasm.sh       # crates/equity → web/src/wasm, plus the preflop equity table
cd web
npm ci
npm run dev
```

## Development

```
crates/equity/  all-in equity per pot (Rust → WebAssembly), on top of Pokercraft Local's core
external/pokercraft-local/  git submodule: Pokercraft Local (hand evaluation, preflop table)
docs/        the hand history format
scripts/     build-wasm.sh
web/         Vite + React + TypeScript + Plotly app
  src/format/     hand history types and card helpers
  src/importer/   zips and text files in; text → hand histories (parsing, checks, de-duplication)
  src/analysis/   per-hand hero results, headline numbers, breakdowns
  src/equity/     loads the equity module; heads-up preflop from Pokercraft Local's table
```

```bash
(cd crates/equity && cargo test --release)   # equity crate
cd web
npm run wasm      # rebuild the WebAssembly module after changing crates/equity
npm test          # unit tests (needs the module built)
npx tsc -b        # typecheck
npm run lint
```

Put Pokerlulu's zips in `data/` (git-ignored). `npx vitest run src/importer/realExport.data.test.ts`
parses them and fails on any consistency warning. That is the check that matters most when the
parser changes.
