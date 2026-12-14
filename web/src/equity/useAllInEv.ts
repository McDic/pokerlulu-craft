/**
 * The hero's all-in EV per hand, worked out in the background the first time it is asked for.
 *
 * Results are kept for the session by hand id (a hand never changes), so switching views or
 * loading another file only computes the hands not seen yet.
 */

import { useEffect, useMemo, useState } from 'react'
import type { AllInResult, AllInSpot } from '../analysis/allIn'
import { allInEv, findAllIn } from '../analysis/allIn'
import type { TimelineEntry } from '../analysis/heroResults'
import { computeShares } from './pool'

export type AllInState =
  | { status: 'idle' | 'unavailable' }
  | { status: 'running'; done: number; total: number }
  | { status: 'done'; results: ReadonlyMap<string, AllInResult> }
  | { status: 'error'; message: string }

export interface AllInSpots {
  spots: AllInSpot[]
  /** All-ins left as played because an opponent's cards were not shown. */
  unknown: number
}

/** Per-pot shares by hand id, kept across mounts for the session. */
let sessionShares: ReadonlyMap<string, number[][]> = new Map()

function tableUrl(): string {
  return new URL('hu_preflop_cache.bin', new URL(import.meta.env.BASE_URL, document.baseURI)).href
}

export function collectSpots(timeline: readonly TimelineEntry[]): AllInSpots {
  const spots: AllInSpot[] = []
  let unknown = 0
  for (const { hero } of timeline) {
    if (!hero) continue
    const found = findAllIn(hero.hand)
    if (found.kind === 'spot') spots.push(found.spot)
    else if (found.kind === 'unknownCards') unknown++
  }
  return { spots, unknown }
}

export function useAllInEv(timeline: readonly TimelineEntry[], active: boolean): AllInState & { found: AllInSpots } {
  const found = useMemo(() => collectSpots(timeline), [timeline])
  const [shares, setShares] = useState(sessionShares)
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const available = typeof Worker !== 'undefined' && typeof WebAssembly !== 'undefined'

  const missing = useMemo(() => found.spots.filter(s => !shares.has(s.handId)), [found, shares])

  useEffect(() => {
    if (!active || !available || missing.length === 0) return
    const controller = new AbortController()
    computeShares(
      missing.map(s => s.equity),
      tableUrl(),
      (done, total) => setProgress({ done, total }),
      controller.signal
    ).then(
      computed => {
        const next = new Map(sessionShares)
        missing.forEach((s, i) => next.set(s.handId, computed[i]))
        sessionShares = next
        setShares(next)
        setProgress(null)
        setError(null)
      },
      (e: unknown) => {
        if (!controller.signal.aborted) setError(String(e))
      }
    )
    return () => controller.abort()
  }, [active, available, missing])

  const results = useMemo(() => {
    if (missing.length > 0) return null
    const map = new Map<string, AllInResult>()
    for (const spot of found.spots) map.set(spot.handId, allInEv(spot, shares.get(spot.handId)!))
    return map
  }, [found, missing, shares])

  if (!active) return { status: 'idle', found }
  if (results) return { status: 'done', results, found }
  if (error) return { status: 'error', message: error, found }
  if (!available) return { status: 'unavailable', found }
  return { status: 'running', done: progress?.done ?? 0, total: progress?.total ?? missing.length, found }
}
