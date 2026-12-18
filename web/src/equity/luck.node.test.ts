/**
 * The luck score, on the real WebAssembly module (run `scripts/build-wasm.sh` first; CI does).
 * The expected scores are Pokercraft Local's own (`LuckCalculator`'s tests in its core).
 */

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import type { AllInResult } from '../analysis/allIn'
import init, { LuckCalculator } from '../wasm/pokerlulu_equity'
import type { LuckCalculatorLike } from './luck'
import { luckResult, luckScore, upperTail } from './luck'

const result = (equity: number, shareWon: number): AllInResult => ({ ev: 0, equity, shareWon })

beforeAll(async () => {
  await init({ module_or_path: readFileSync(resolve(__dirname, '../wasm/pokerlulu_equity_bg.wasm')) })
})

describe('luck score', () => {
  it("matches Pokercraft Local's", () => {
    // Won at 20%, lost at 50%: one win or fewer has probability 0.9, so the score is the normal
    // quantile of 0.9, and the top is the other 10%.
    const two = luckScore([result(0.2, 1), result(0.5, 0)], new LuckCalculator())!
    expect(two).toBeCloseTo(1.2816, 4)
    expect(upperTail(two)).toBeCloseTo(0.1, 6)

    const three = luckScore([result(0.2, 1), result(0.5, 0), result(0.8, 1)], new LuckCalculator())!
    expect(three).toBeCloseTo(1.405, 3)
    expect(upperTail(three)).toBeCloseTo(0.08, 6)
  })

  it('is +∞ when nothing could have gone better', () => {
    expect(luckScore([result(0.3, 1)], new LuckCalculator())).toBe(Infinity)
    expect(upperTail(Infinity)).toBe(0)
  })

  it('takes a hair under all as all, which the module would refuse at 100% equity', () => {
    // The rake does not divide between pots exactly in proportion.
    expect(luckResult(result(1, 0.995))).toEqual({ equity: 1, actual: 1 })
    expect(luckResult(result(0, 0.004))).toEqual({ equity: 0, actual: 0 })
    expect(luckResult(result(0.5, 0.5))).toEqual({ equity: 0.5, actual: 0.5 })
    expect(luckScore([result(1, 0.995), result(0.2, 1), result(0.5, 0)], new LuckCalculator())).toBeCloseTo(1.2816, 4)
  })
})

describe('luckScore', () => {
  /** A stand-in that refuses a win at 0% equity, like the module, and records what it was given. */
  function fake() {
    const added: [number, number][] = []
    let freed = false
    const calculator: LuckCalculatorLike = {
      addResult(equity, actual) {
        if (equity === 0 && actual > 0) throw new Error('Cannot win with 0% equity')
        added.push([equity, actual])
      },
      luckScore: () => added.length,
      free: () => {
        freed = true
      },
    }
    return { calculator, added, freed: () => freed }
  }

  it('leaves out what the module refuses, and frees it', () => {
    const f = fake()
    // Clamped to 0% equity, a 2% share can only be refused: it is not near enough to nothing.
    expect(luckScore([result(-1e-12, 0.02), result(0.4, 1)], f.calculator)).toBe(1)
    expect(f.added).toEqual([[0.4, 1]])
    expect(f.freed()).toBe(true)
  })

  it('has nothing to say without results', () => {
    const f = fake()
    expect(luckScore([], f.calculator)).toBeNull()
    expect(f.freed()).toBe(true)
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
