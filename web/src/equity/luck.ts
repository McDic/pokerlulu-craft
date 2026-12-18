/**
 * The luck score: how far the hero's all-in results ran from what their equities promised, as
 * Pokercraft Local gives it, worked out by Pokercraft Local's core (`LuckCalculator` in the equity
 * module).
 *
 * Each all-in is a coin weighted by the hero's equity. How many of them the hero wins then follows
 * a Poisson binomial distribution, which the core works out exactly (one convolution per all-in,
 * by FFT). The score is the share of that distribution at or below the number actually won, read
 * off the standard normal curve: +2 is a result only about 2.3% of the ways these all-ins could
 * have gone would beat, −2 one that about 97.7% of them would.
 *
 * Pokercraft Local's choices, kept so the two tools give the same number:
 *
 * - The share counts the number won itself, so a result right on expectation scores a little above
 *   0 (5 of 10 coinflips: +0.31; 50 of 100: +0.10), and winning every all-in scores +∞.
 * - A split counts as the share won (a two-way chop as half), and the core rounds the total down
 *   to whole wins, so a total a hair under a whole number (odd chips of rake) loses a win.
 *
 * What this side adds:
 *
 * - A share within 1% of all or nothing counts as all or nothing, the rule the chart's won and lost
 *   follow. The rake does not divide between pots exactly in proportion, so a hand that took
 *   everything can come out a hair under 1, which the core would refuse at 100% equity.
 * - A result the core still refuses (it cannot be won at 0% or lost at 100%) is left out, as
 *   Pokercraft Local does.
 */

import type { AllInResult } from '../analysis/allIn'
import { outcomeOf } from '../visualization/allInChart'

/** The parts of the core's `LuckCalculator` used here. */
export interface LuckCalculatorLike {
  addResult(equity: number, actual: number): void
  luckScore(): number
  free(): void
}

/** What one all-in adds to the luck score: the hero's equity, and the share actually won. */
export function luckResult(r: AllInResult): { equity: number; actual: number } {
  const outcome = outcomeOf(r.shareWon)
  return {
    equity: Math.min(1, Math.max(0, r.equity)),
    actual: outcome === 'won' ? 1 : outcome === 'lost' ? 0 : r.shareWon,
  }
}

/**
 * The luck score of these all-ins, or null when there is none to score. +∞ when every all-in was
 * won; −∞ when the result is too far below expectation to tell from impossible. Frees the
 * calculator.
 */
export function luckScore(results: Iterable<AllInResult>, calculator: LuckCalculatorLike): number | null {
  try {
    let added = 0
    for (const r of results) {
      const { equity, actual } = luckResult(r)
      try {
        calculator.addResult(equity, actual)
        added++
      } catch {
        // Refused as impossible: see the module comment.
      }
    }
    return added > 0 ? calculator.luckScore() : null
  } finally {
    calculator.free()
  }
}

/** Loads the equity module on this thread (once; it is small) and works out the luck score. */
export async function computeLuckScore(results: Iterable<AllInResult>): Promise<number | null> {
  const wasm = await import('../wasm/pokerlulu_equity')
  await wasm.default()
  return luckScore(results, new wasm.LuckCalculator())
}

/**
 * The "top X%" that goes with a score: the share of the standard normal curve above it, which is
 * the share of the ways these all-ins could have gone that would have won more.
 */
export function upperTail(score: number): number {
  if (score === Infinity) return 0
  if (score === -Infinity) return 1
  return erfc(score / Math.SQRT2) / 2
}

/** The complementary error function, to a relative error below 1.2e-7 (Numerical Recipes' erfcc). */
function erfc(x: number): number {
  const z = Math.abs(x)
  const t = 1 / (1 + z / 2)
  const poly =
    -1.26551223 +
    t *
      (1.00002368 +
        t *
          (0.37409196 +
            t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277))))))))
  const r = t * Math.exp(-z * z + poly)
  return x >= 0 ? r : 2 - r
}
