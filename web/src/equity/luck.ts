/**
 * The luck score: how far the hero's all-in results ran from what their equities promised, worked
 * out by Pokercraft Local's core (`LuckCalculator` in the equity module), as Pokercraft Local gives
 * it.
 *
 * Each all-in is a coin weighted by the hero's equity. How many of them the hero wins, W, then
 * follows a Poisson binomial distribution, which the core works out exactly (by FFT). The score is
 * the share of that distribution that did no better than the hero, read off the standard normal
 * curve: +2 is a result only about 2.3% of the ways these all-ins could have gone would beat, −2
 * one that about 97.7% of them would.
 *
 * W is a whole number, so many of those ways tie with the hero's result, and the share is a range:
 * `lower` counts every tie as having done better, Pr(W < w); `upper` counts none, Pr(W ≤ w); and
 * `middle`, the score shown, counts half (the mid-p value). The middle sits near 0 for a result on
 * expectation and stays finite when every all-in was won or lost, where one end of the range is
 * infinite. A split counts as the share won; the core spreads each whole win count over the half
 * win either side of it, so a fractional total falls smoothly between its neighbours.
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

/** The three luck scores, as plain numbers: see the module comment. Any of them can be infinite. */
export interface LuckScoreRange {
  lower: number
  middle: number
  upper: number
}

/** The parts of the core's `LuckCalculator` used here. */
export interface LuckCalculatorLike {
  addResult(equity: number, actual: number): void
  /** The core's `LuckScores` object, which has to be freed. */
  luckScores(): LuckScoreRange & { free(): void }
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

/** The luck scores of these all-ins, or null when there is none to score. Frees the calculator. */
export function luckScores(results: Iterable<AllInResult>, calculator: LuckCalculatorLike): LuckScoreRange | null {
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
    if (added === 0) return null
    const scores = calculator.luckScores()
    try {
      return { lower: scores.lower, middle: scores.middle, upper: scores.upper }
    } finally {
      scores.free()
    }
  } finally {
    calculator.free()
  }
}

/** Loads the equity module on this thread (once; it is small) and works out the luck scores. */
export async function computeLuckScores(results: Iterable<AllInResult>): Promise<LuckScoreRange | null> {
  const wasm = await import('../wasm/pokerlulu_equity')
  await wasm.default()
  return luckScores(results, new wasm.LuckCalculator())
}

/**
 * The "top X%" that goes with a score: the share of the standard normal curve above it. For the
 * middle score, that is the share of the ways these all-ins could have gone that won more than
 * the hero, counting half of those that tied (so one all-in won at 30% is "top 15%", though
 * nothing could have done better).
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
