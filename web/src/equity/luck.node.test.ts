/**
 * The luck scores, on the real WebAssembly module (run `scripts/build-wasm.sh` first; CI does).
 * The expected scores are Pokercraft Local's own (`LuckCalculator`'s tests in its core).
 */

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import type { AllInResult } from '../analysis/allIn'
import init, { LuckCalculator } from '../wasm/pokerlulu_equity'
import type { LuckCalculatorLike, LuckScoreRange } from './luck'
import { luckResult, luckScores, upperTail } from './luck'

const result = (equity: number, shareWon: number): AllInResult => ({ ev: 0, equity, shareWon })

/** The scores match these to four decimals; infinite ones exactly. */
function expectScores(got: LuckScoreRange | null, want: LuckScoreRange) {
  expect(got).not.toBeNull()
  for (const key of ['lower', 'middle', 'upper'] as const) {
    if (Number.isFinite(want[key])) expect(got![key]).toBeCloseTo(want[key], 4)
    else expect(got![key]).toBe(want[key])
  }
}

beforeAll(async () => {
  await init({ module_or_path: readFileSync(resolve(__dirname, '../wasm/pokerlulu_equity_bg.wasm')) })
})

describe('luck scores', () => {
  it("match Pokercraft Local's", () => {
    // Won at 20%, lost at 50%: no win 0.4, one 0.5, two 0.1. One win: below it 0.4, half the ties
    // 0.65, all of them 0.9, read off the normal curve.
    const two = luckScores([result(0.2, 1), result(0.5, 0)], new LuckCalculator())
    expectScores(two, { lower: -0.2533, middle: 0.3853, upper: 1.2816 })
    expect(upperTail(two!.middle)).toBeCloseTo(0.35, 6)

    const three = luckScores([result(0.2, 1), result(0.5, 0), result(0.8, 1)], new LuckCalculator())
    expectScores(three, { lower: 0, middle: 0.5534, upper: 1.4051 })
  })

  it('leave only the upper end infinite when nothing could have gone better', () => {
    expectScores(luckScores([result(0.3, 1)], new LuckCalculator()), { lower: 0.5244, middle: 1.0364, upper: Infinity })
    expect(upperTail(Infinity)).toBe(0)
  })

  it('put a result on expectation at 0', () => {
    const coinflips = Array.from({ length: 32 }, (_, i) => result(0.5, i < 16 ? 1 : 0))
    expect(Math.abs(luckScores(coinflips, new LuckCalculator())!.middle)).toBeLessThan(1e-9)
  })

  it('take a hair under all as all, which the module would refuse at 100% equity', () => {
    // The rake does not divide between pots exactly in proportion.
    expect(luckResult(result(1, 0.995))).toEqual({ equity: 1, actual: 1 })
    expect(luckResult(result(0, 0.004))).toEqual({ equity: 0, actual: 0 })
    expect(luckResult(result(0.5, 0.5))).toEqual({ equity: 0.5, actual: 0.5 })
    // A certain win shifts every count by one and changes no score.
    expectScores(luckScores([result(1, 0.995), result(0.2, 1), result(0.5, 0)], new LuckCalculator()), {
      lower: -0.2533,
      middle: 0.3853,
      upper: 1.2816,
    })
  })
})

describe('luckScores', () => {
  /** A stand-in that refuses a win at 0% equity, like the module, and records what it was given. */
  function fake() {
    const added: [number, number][] = []
    const freed = { calculator: false, scores: false }
    const calculator: LuckCalculatorLike = {
      addResult(equity, actual) {
        if (equity === 0 && actual > 0) throw new Error('Cannot win with 0% equity')
        added.push([equity, actual])
      },
      luckScores: () => ({
        lower: -added.length,
        middle: 0,
        upper: added.length,
        free: () => {
          freed.scores = true
        },
      }),
      free: () => {
        freed.calculator = true
      },
    }
    return { calculator, added, freed }
  }

  it('leaves out what the module refuses, and frees both what it made and the calculator', () => {
    const f = fake()
    // Clamped to 0% equity, a 2% share can only be refused: it is not near enough to nothing.
    expect(luckScores([result(-1e-12, 0.02), result(0.4, 1)], f.calculator)).toEqual({ lower: -1, middle: 0, upper: 1 })
    expect(f.added).toEqual([[0.4, 1]])
    expect(f.freed).toEqual({ calculator: true, scores: true })
  })

  it('has nothing to say without results', () => {
    const f = fake()
    expect(luckScores([], f.calculator)).toBeNull()
    expect(f.freed.calculator).toBe(true)
  })
})

describe('upperTail', () => {
  it('is the share of the normal curve above the score', () => {
    expect(upperTail(0)).toBeCloseTo(0.5, 7)
    expect(upperTail(1.959964)).toBeCloseTo(0.025, 7)
    expect(upperTail(-1.959964)).toBeCloseTo(0.975, 7)
    expect(upperTail(-Infinity)).toBe(1)
  })
})
