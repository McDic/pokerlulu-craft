/**
 * Spreads equity spots over several workers, one per spare CPU core.
 *
 * Exact equity for a multiway preflop all-in takes about 50 ms (1.4 million boards, three hands);
 * everything else takes a millisecond or less. Spots are handed out quickest first, each to
 * whichever worker is free: the count moves at once, and the few slow ones then run side by side
 * on every worker instead of queueing behind each other.
 */

import type { EquitySpot } from './engine'
import type { FromWorker, ToWorker } from './equity.worker'

/** A rough cost, for ordering: boards still to enumerate, times players to rank on each. */
export function spotCost(spot: EquitySpot): number {
  const missing = 5 - spot.board.length
  const remaining = 52 - 2 * spot.hands.length - spot.board.length
  let boards = 1
  for (let i = 0; i < missing; i++) boards = (boards * (remaining - i)) / (i + 1)
  // Heads-up preflop is a table lookup.
  if (spot.hands.length === 2 && spot.board.length === 0 && spot.pots.length === 1) return 0
  return boards * spot.hands.length
}

export function workerCount(spots: number): number {
  const cores = typeof navigator !== 'undefined' && navigator.hardwareConcurrency ? navigator.hardwareConcurrency : 4
  // One core stays with the page; each worker holds its own copy of the module and table.
  return Math.max(1, Math.min(spots, cores - 1, 12))
}

/**
 * Works out every spot's per-pot shares. `onResult` is called with each spot's shares as soon as
 * they are known, so work done before an abort is not lost. Rejects on the first failure;
 * `signal` stops the workers.
 */
export function computeShares(
  spots: readonly EquitySpot[],
  tableUrl: string,
  onResult: (index: number, shares: number[][]) => void,
  signal?: AbortSignal
): Promise<number[][][]> {
  if (spots.length === 0) return Promise.resolve([])
  const order = spots.map((_, i) => i).sort((a, b) => spotCost(spots[a]) - spotCost(spots[b]))
  const results: number[][][] = new Array(spots.length)
  let next = 0
  let done = 0

  return new Promise((resolve, reject) => {
    const workers: Worker[] = []
    const stop = () => workers.forEach(w => w.terminate())
    signal?.addEventListener('abort', () => {
      stop()
      reject(new DOMException('aborted', 'AbortError'))
    })
    const send = (worker: Worker) => {
      if (next >= order.length) return
      const index = order[next++]
      worker.postMessage({ type: 'job', index, spot: spots[index] } satisfies ToWorker)
    }
    for (let i = 0; i < workerCount(spots.length); i++) {
      const worker = new Worker(new URL('./equity.worker.ts', import.meta.url), { type: 'module' })
      workers.push(worker)
      worker.onmessage = (event: MessageEvent<FromWorker>) => {
        const m = event.data
        if (m.type === 'ready') return send(worker)
        if (m.type === 'error') {
          stop()
          return reject(new Error(m.message))
        }
        results[m.index] = m.shares
        done++
        onResult(m.index, m.shares)
        if (done === spots.length) {
          stop()
          resolve(results)
        } else {
          send(worker)
        }
      }
      worker.onerror = event => {
        stop()
        reject(new Error(event.message || 'equity worker failed'))
      }
      worker.postMessage({ type: 'init', tableUrl } satisfies ToWorker)
    }
  })
}
