/**
 * All-in equity in the browser: Pokercraft Local's poker core compiled to WebAssembly, plus the
 * per-pot settlement in `crates/equity`.
 *
 * Heads-up preflop spots, the most common all-in, are looked up in Pokercraft Local's
 * precomputed table instead of enumerating 1.7 million boards. Everything else is enumerated
 * exactly: every remaining board, with every shown hand out of the deck, every pot settled on it.
 *
 * Built by `scripts/build-wasm.sh` into `src/wasm/` (generated, not committed).
 */

import init, { HUPreflopEquityCache, potShares } from '../wasm/pokerlulu_equity'
import type { InitInput } from '../wasm/pokerlulu_equity'

export interface EquitySpot {
  /** Each player's hole cards, as `"As"`, `"Td"`. */
  hands: Array<[string, string]>
  /** Community cards already dealt when the money went in. */
  board: string[]
  /** For each pot, the indices into `hands` of the players eligible for it. */
  pots: number[][]
}

export interface EquityEngine {
  /** `shares[p][i]`: player `i`'s expected share of pot `p`, between 0 and 1. */
  shares(spot: EquitySpot): number[][]
}

/**
 * Loads the module (from `wasm` if given: bytes in tests, otherwise the bundled file) and the
 * heads-up preflop table (gzip bytes), if available. Without the table every spot is enumerated.
 */
export async function createEngine(wasm?: InitInput, preflopTable?: Uint8Array | null): Promise<EquityEngine> {
  await init(wasm === undefined ? undefined : { module_or_path: wasm })
  const table = preflopTable ? new HUPreflopEquityCache(preflopTable) : null

  return {
    shares({ hands, board, pots }) {
      const headsUpPreflop =
        table !== null && hands.length === 2 && board.length === 0 && pots.length === 1 && pots[0].length === 2
      if (headsUpPreflop) {
        const [[a, b], [c, d]] = hands
        const first = table.getEquity(a, b, c, d)
        return [[first, 1 - first]]
      }
      const flat = potShares(
        hands.flat(),
        board,
        pots.map(p => p.length),
        pots.flat()
      )
      const n = hands.length
      return pots.map((_, p) => Array.from(flat.subarray(p * n, (p + 1) * n)))
    },
  }
}
