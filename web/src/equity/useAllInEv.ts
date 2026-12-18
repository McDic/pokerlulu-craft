/**
 * A view's window onto the shared all-in equities (`allInStore.ts`): the hero's all-in spots
 * among these hands, and their results once every one is worked out.
 *
 * `active` says whether the view is showing them now. Only an active view asks the store for
 * work; results already worked out are kept either way, so switching back is instant.
 */

import { useEffect, useMemo, useSyncExternalStore } from 'react'
import type { AllInResult, AllInSpots } from '../analysis/allIn'
import { allInEv, collectAllIns, spotKey } from '../analysis/allIn'
import type { HeroHand } from '../analysis/heroResults'
import type { AllInStore } from './allInStore'
import { allInStore } from './allInStore'

export type AllInState =
  | { status: 'idle' | 'unavailable' }
  | { status: 'running'; done: number; total: number }
  | { status: 'done'; results: ReadonlyMap<string, AllInResult> }
  | { status: 'error'; message: string }

export function useAllInEv(
  heroes: readonly HeroHand[],
  active: boolean,
  store: AllInStore = allInStore
): AllInState & { found: AllInSpots } {
  const found = useMemo(() => collectAllIns(heroes.map(h => h.hand)), [heroes])
  const { shares, error } = useSyncExternalStore(store.subscribe, store.getSnapshot)

  useEffect(() => {
    if (!active || !store.available || found.spots.length === 0) return
    return store.want(found.spots)
  }, [active, store, found])

  const done = useMemo(() => found.spots.filter(s => shares.has(spotKey(s))).length, [found, shares])
  const results = useMemo(() => {
    if (done < found.spots.length) return null
    const map = new Map<string, AllInResult>()
    for (const spot of found.spots) map.set(spot.handId, allInEv(spot, shares.get(spotKey(spot))!))
    return map
  }, [found, shares, done])

  if (!active) return { status: 'idle', found }
  if (results) return { status: 'done', results, found }
  if (error) return { status: 'error', message: error, found }
  if (!store.available) return { status: 'unavailable', found }
  return { status: 'running', done, total: found.spots.length, found }
}
