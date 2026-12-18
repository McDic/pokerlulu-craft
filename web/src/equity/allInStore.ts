/**
 * The hero's all-in equities, worked out once per hand and shared by every chart that shows them.
 *
 * More than one view reads them (the profit graph's all-in EV view, the all-in equity chart), and
 * each may ask at a different moment. So the work lives here, not in a component:
 *
 * - Readers say which spots they want (`want`) and withdraw when they stop showing them. The store
 *   computes the union, each hand once, one run at a time.
 * - Each hand's per-pot shares are kept for the session, by hand and hero (`spotKey`): a hand
 *   never changes, so loading another file, or clearing and loading again, only computes hands
 *   not seen yet.
 * - Results are kept as they arrive. When the wanted set changes mid-run (a file was added, the
 *   data was cleared), the run stops and a new one starts for whatever is still missing; nothing
 *   already worked out is lost. When nobody wants anything, the run stops.
 * - A failure is reported to every reader. It is not retried on its own, which would loop; the
 *   next change in what is wanted tries again.
 *
 * The calculation itself is in `analysis/allIn.ts` (pots, EV) and the worker pool (`pool.ts`).
 */

import type { AllInSpot } from '../analysis/allIn'
import { spotKey } from '../analysis/allIn'
import type { EquitySpot } from './engine'
import { computeShares } from './pool'

/** Works out each spot's per-pot shares, calling `onResult` as each one is known. */
export type ComputeShares = (
  spots: readonly EquitySpot[],
  onResult: (index: number, shares: number[][]) => void,
  signal: AbortSignal
) => Promise<unknown>

export interface AllInSnapshot {
  /** Per-pot shares (`shares[pot][player]`) by `spotKey`: the hand, and whose hand it is. */
  shares: ReadonlyMap<string, number[][]>
  /** Why the last run failed; cleared when the next one starts. */
  error: string | null
}

export interface AllInStore {
  /** Whether this browser can run the calculation at all. */
  readonly available: boolean
  subscribe(listener: () => void): () => void
  getSnapshot(): AllInSnapshot
  /** Asks for these spots' shares. Returns the function that withdraws the request. */
  want(spots: readonly AllInSpot[]): () => void
}

export function createAllInStore(compute: ComputeShares, available = true): AllInStore {
  let snapshot: AllInSnapshot = { shares: new Map(), error: null }
  const listeners = new Set<() => void>()
  const requests = new Map<symbol, readonly AllInSpot[]>()
  /** The run in progress: the hands it was given, and how to stop it. */
  let run: { ids: string[]; controller: AbortController } | null = null
  /** The set of hands the last failed run was asked for, so it is not retried in a loop. */
  let failed: string | null = null
  let scheduled = false

  const publish = (next: AllInSnapshot) => {
    snapshot = next
    for (const listener of listeners) listener()
  }

  /** Every wanted spot without shares yet, each hand once, in a stable order. */
  function missing(): AllInSpot[] {
    const byId = new Map<string, AllInSpot>()
    for (const spots of requests.values()) {
      for (const spot of spots) if (!snapshot.shares.has(spotKey(spot))) byId.set(spotKey(spot), spot)
    }
    return [...byId.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([, spot]) => spot)
  }

  function start(spots: AllInSpot[]): void {
    const controller = new AbortController()
    const ids = spots.map(spotKey)
    const current = { ids, controller }
    run = current
    if (snapshot.error !== null) publish({ ...snapshot, error: null })
    compute(
      spots.map(s => s.equity),
      (index, shares) => {
        // A hand's shares are right whichever run worked them out, so even a late one is kept.
        const next = new Map(snapshot.shares)
        next.set(ids[index], shares)
        publish({ ...snapshot, shares: next })
      },
      controller.signal
    ).then(
      () => {
        if (run !== current) return
        run = null
        // A run that ended without every result would otherwise be started again, and again.
        if (ids.some(id => !snapshot.shares.has(id))) {
          failed = key(missing())
          publish({ ...snapshot, error: 'equity results missing' })
          return
        }
        reconcile()
      },
      (e: unknown) => {
        if (controller.signal.aborted || run !== current) return
        run = null
        failed = key(missing())
        publish({ ...snapshot, error: e instanceof Error ? e.message : String(e) })
      }
    )
  }

  /** Starts, keeps or stops the run so that it covers exactly what is wanted and missing. */
  function reconcile(): void {
    scheduled = false
    const todo = missing()
    if (run) {
      const left = run.ids.filter(id => !snapshot.shares.has(id))
      if (key(todo) === [...left].sort().join(',')) return
      run.controller.abort()
      run = null
    }
    if (todo.length === 0 || !available) return
    if (key(todo) === failed) return
    start(todo)
  }

  /**
   * Readers come and go during one render (React mounts, or re-runs an effect, in quick
   * succession); deciding once they have settled avoids stopping a run only to start it again.
   */
  function schedule(): void {
    if (scheduled) return
    scheduled = true
    queueMicrotask(reconcile)
  }

  return {
    available,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    getSnapshot: () => snapshot,
    want(spots) {
      const id = Symbol('reader')
      requests.set(id, spots)
      // A new request is a reason to try again after a failure.
      failed = null
      schedule()
      return () => {
        requests.delete(id)
        schedule()
      }
    },
  }
}

function key(spots: readonly AllInSpot[]): string {
  return spots
    .map(spotKey)
    .sort()
    .join(',')
}

function tableUrl(): string {
  return new URL('hu_preflop_cache.bin', new URL(import.meta.env.BASE_URL, document.baseURI)).href
}

/** The one store the app reads. */
export const allInStore: AllInStore = createAllInStore(
  (spots, onResult, signal) => computeShares(spots, tableUrl(), onResult, signal),
  typeof Worker !== 'undefined' && typeof WebAssembly !== 'undefined'
)
