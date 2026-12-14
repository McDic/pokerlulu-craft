# Pokerlulu Craft

A local analysis tool for your [Pokerlulu](https://pokerlulu.com) **Ring Game** hand history,
in the spirit of [Pokercraft Local](https://github.com/McDic/pokercraft-local).

Every number is rebuilt from individual hands: each pot is settled seat by seat and checked against
the stacks Pokerlulu recorded. Rake is shown, not hidden. Everything runs in your browser; your
hands are never uploaded.

**Open it at <https://lulucraft.mcdic.net>.**

## Features (v1)

- **Exporter** that downloads your ring-game hands, including every hand's full action log: a
  bookmark you click on pokerlulu.com, or the same script pasted into the console
- **Own hand history format** ([spec](docs/hand-history-format.md)): stakes, seats and positions,
  stacks, posts (blinds, straddles, entry posts), every action by street, run-it-twice boards,
  and settlement with rake
- **Archive**: merge any number of exports and archives (duplicates removed) and save them as one
  gzipped file. It keeps Pokerlulu's original data, not converted hands, so a converter fix later
  applies to every archived hand.
- **Profit graph**: cumulative result in bb or chips. The rake view adds a before-rake line and a
  reference line of Pokerlulu's own per-hand profit covering every hand, including those whose logs
  are not downloaded yet. The showdown view splits the result into hands taken to showdown and the
  rest. The all-in EV view replaces every all-in with its expected value: exact equity over every
  runout (main and side pots settled separately, using only the cards that were shown), worked out
  in the browser with [Pokercraft Local](https://github.com/McDic/pokercraft-local)'s poker core
  compiled to WebAssembly. Pokerlulu's own all-in EV is drawn beside it as a reference.
- **Results breakdown**: win rate and rake paid by position, stake, pot size, day, hour or
  starting-hand class (Pokercraft Local's 15 classes), with 95% confidence intervals and a table
  view. Every hand is counted in big blinds at its own stake, so a big stake never outweighs a
  small one.
- **Preflop**: VPIP, PFR, RFI, 3-bet and fold to 3-bet by position, each with its number of chances,
  and a 13×13 starting-hand grid of how often each hand was played, raised or opened, by position.
  Both can be narrowed to one table size (six players down to heads-up).
- **Headline numbers**: rebuilt hands (and the share of all hands that is), net, bb/100, rake paid,
  bb/100 before rake. Alongside them are Pokerlulu's own figures, over all hands and over the same
  rebuilt hands.

## 1. Export your hands

Pokerlulu has no download button for hand history, so this project ships an exporter that runs in
your own logged-in Pokerlulu tab.

1. Log in at <https://pokerlulu.com> on a desktop browser.
2. In [the web app](https://lulucraft.mcdic.net), drag the **Pokerlulu Craft export** button to
   your bookmarks bar. You only do this once; Ctrl+Shift+B shows the bar if it is hidden.
3. On pokerlulu.com, click that bookmark. A progress panel appears.
4. When it says Done, `pokerlulu-ring_<first>_<last>_<time>.json` is downloaded.

The bookmark is [`collector/pokerlulu-export.js`](collector/pokerlulu-export.js), minified when the
app is built. It holds a copy of the script, so when the exporter is updated, drag the button again.
You can also paste the script into the DevTools console instead: the web app shows it in full and
has a **Copy exporter script** button. Chrome asks you to type `allow pasting` the first time.

The script makes the same read-only requests as Pokerlulu's own "핸드 히스토리" page, one at a time.
It slows down by itself when Pokerlulu rate-limits it.

- **The first export of ~10k hands takes 4–5 hours.** Going faster gets your account rate-limited, and your hand history page stops loading too while that lasts.
- **You can stop at any time.** "Stop & save" gives you a file with everything so far.
- **Running the script again resumes.** Fetched hands are cached in your browser and never downloaded twice.

**Pokerlulu keeps ring-game hands for 30 days only.** Export every few weeks, then load the new
export together with your archive and save the archive again.

These are Pokerlulu's internal endpoints, not a public API, so the exporter may break whenever the
site changes.

## 2. Analyze

Open [the web app](https://lulucraft.mcdic.net), drop your export (and archive) files in, and read
the results. To run it locally (needs Node 24, and Rust with the `wasm32-unknown-unknown` target and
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
collector/   the exporter (plain JS, pasted into the browser console)
crates/equity/  all-in equity per pot (Rust → WebAssembly), on top of Pokercraft Local's core
external/pokercraft-local/  git submodule: Pokercraft Local (hand evaluation, preflop table)
docs/        the hand history format
scripts/     build-wasm.sh
web/         Vite + React + TypeScript + Plotly app
  plugins/        the exporter as a bookmarklet, minified at build time
  src/format/     hand history types and card helpers
  src/importer/   loading files; raw data → hand histories (day summaries, log conversion, checks)
  src/archive/    raw data merged across files, the gzipped archive file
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

Put real exports in `data/` (git-ignored). `npx vitest run src/importer/realExport.data.test.ts`
converts them and fails on any consistency warning. That is the check that matters most when the
converter changes.
