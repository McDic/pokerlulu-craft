/**
 * The real WebAssembly module, loaded from `src/wasm/` (run `scripts/build-wasm.sh` first; CI
 * does). The exact values are checked against the Rust crate's own tests and native enumeration.
 */

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import type { EquityEngine } from './engine'
import { createEngine } from './engine'
import { potShares } from '../wasm/pokerlulu_equity'

const WEB = resolve(__dirname, '../..')
let engine: EquityEngine
let withoutTable: EquityEngine

beforeAll(async () => {
  const wasm = readFileSync(resolve(WEB, 'src/wasm/pokerlulu_equity_bg.wasm'))
  const table = new Uint8Array(readFileSync(resolve(WEB, 'public/hu_preflop_cache.bin')))
  engine = await createEngine(wasm, table)
  withoutTable = await createEngine(wasm, null)
})

describe('equity engine', () => {
  it("answers heads-up preflop from Pokercraft Local's table", () => {
    // AsAd against KsKd over all 1,712,304 boards, enumerated natively: 0.8264.
    const [[aces, kings]] = engine.shares({ hands: [['As', 'Ad'], ['Ks', 'Kd']], board: [], pots: [[0, 1]] })
    expect(aces).toBeCloseTo(0.8264, 4)
    expect(aces + kings).toBeCloseTo(1, 12)
  })

  it('counts outs exactly with cards to come', () => {
    // Kings need one of two kings among 44 rivers. Without the table the result is the same.
    for (const e of [engine, withoutTable]) {
      const [[, kings]] = e.shares({ hands: [['As', 'Ad'], ['Ks', 'Kd']], board: ['2c', '7h', '9d', 'Jc'], pots: [[0, 1]] })
      expect(kings).toBeCloseTo(2 / 44, 12)
    }
  })

  it('settles side pots on one runout with every shown card dead', () => {
    // Player 0 is in the main pot only. Player 1's flush draw wins the side pot on 5 of 42 rivers
    // (see crates/equity); player 0's hearts are out of the deck.
    const shares = engine.shares({
      hands: [['Ah', 'Kh'], ['Qh', 'Jh'], ['9c', '9d']],
      board: ['9s', '4h', '2h', '7c'],
      pots: [[0, 1, 2], [1, 2]],
    })
    expect(shares[1][1]).toBeCloseTo(5 / 42, 12)
    expect(shares[1][0]).toBe(0)
    for (const pot of shares) expect(pot.reduce((s, v) => s + v, 0)).toBeCloseTo(1, 12)
  })

  it('reports bad input instead of guessing', () => {
    expect(() => engine.shares({ hands: [['As', 'Ad'], ['As', 'Kd']], board: [], pots: [[0, 1]] })).toThrow()
    // A player named twice in a pot would count as two winners of a tie.
    const river = ['2c', '7h', '9d', 'Jc', '3s']
    expect(() => engine.shares({ hands: [['As', 'Ad'], ['Ks', 'Kd']], board: river, pots: [[0, 0, 1]] })).toThrow(
      /twice/
    )
  })

  it('rejects pot sizes that overrun the eligible list, even past 32 bits', () => {
    // 1 + 4294967295 wraps to 0 in 32-bit arithmetic: an error, not a crash of the module.
    const hands = ['As', 'Ad', 'Ks', 'Kd']
    expect(() => potShares(hands, ['2c', '7h', '9d', 'Jc'], [1, 4294967295], [0])).toThrow(/potSizes/)
    expect(() => potShares(hands, ['2c', '7h', '9d', 'Jc'], [3], [0, 1])).toThrow(/potSizes/)
  })
})
