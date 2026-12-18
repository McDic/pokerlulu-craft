import { describe, expect, it } from 'vitest'
import type { AllInSpot } from '../analysis/allIn'
import type { ComputeShares } from './allInStore'
import { createAllInStore } from './allInStore'
import type { EquitySpot } from './engine'

/** A spot whose equity input names its hand, so the fake engine can tell spots apart. */
const spot = (handId: string): AllInSpot => ({
  handId,
  street: 'preflop',
  seats: [0, 1],
  heroIndex: 0,
  equity: { hands: [['As', 'Ad'], ['Kc', 'Kd']], board: [handId], pots: [[0, 1]] } as EquitySpot,
  pots: [{ amount: 200, eligible: [0, 1] }],
  heroInvested: 100,
  heroWon: 0,
  rakeFraction: 0,
})
const idOf = (s: EquitySpot) => s.board[0]

/** A fake engine: records every run, and finishes a run's spots when the test says so. */
function fakeEngine() {
  const runs: Array<{
    ids: string[]
    signal: AbortSignal
    finish: (ids?: string[]) => void
    fail: (message: string) => void
  }> = []
  const compute: ComputeShares = (spots, onResult, signal) =>
    new Promise((resolve, reject) => {
      const ids = spots.map(idOf)
      runs.push({
        ids,
        signal,
        finish: (only = ids) => {
          for (const id of only) onResult(ids.indexOf(id), [[0.5, 0.5]])
          if (only.length === ids.length) resolve(undefined)
        },
        fail: message => reject(new Error(message)),
      })
      signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
    })
  return { compute, runs }
}

const settle = () => new Promise(resolve => setTimeout(resolve, 0))

describe('allInStore', () => {
  it('works each hand out once, however many readers ask for it', async () => {
    const { compute, runs } = fakeEngine()
    const store = createAllInStore(compute)
    store.want([spot('a'), spot('b')])
    store.want([spot('b'), spot('a')])
    await settle()
    expect(runs.map(r => r.ids)).toEqual([['a', 'b']])

    runs[0].finish()
    await settle()
    expect([...store.getSnapshot().shares.keys()].sort()).toEqual(['a@0', 'b@0'])
    // A third reader asking later finds them done.
    store.want([spot('a')])
    await settle()
    expect(runs).toHaveLength(1)
  })

  it('publishes each result as it arrives', async () => {
    const { compute, runs } = fakeEngine()
    const store = createAllInStore(compute)
    let updates = 0
    store.subscribe(() => updates++)
    store.want([spot('a'), spot('b')])
    await settle()
    runs[0].finish(['a'])
    expect(store.getSnapshot().shares.has('a@0')).toBe(true)
    expect(store.getSnapshot().shares.has('b@0')).toBe(false)
    expect(updates).toBe(1)
  })

  it('restarts for what is still missing when the wanted hands change, keeping what is done', async () => {
    const { compute, runs } = fakeEngine()
    const store = createAllInStore(compute)
    const stop = store.want([spot('a'), spot('b')])
    await settle()
    runs[0].finish(['a'])
    // Another file is loaded: the reader now wants b and c.
    stop()
    store.want([spot('b'), spot('c')])
    await settle()
    expect(runs[0].signal.aborted).toBe(true)
    expect(runs[1].ids).toEqual(['b', 'c'])
    expect(store.getSnapshot().shares.has('a@0')).toBe(true)
  })

  it('does not stop a run for a reader that leaves and comes back at once', async () => {
    const { compute, runs } = fakeEngine()
    const store = createAllInStore(compute)
    const stop = store.want([spot('a')])
    await settle()
    // React re-running an effect: withdraw, then ask again, in one go.
    stop()
    store.want([spot('a')])
    await settle()
    expect(runs).toHaveLength(1)
    expect(runs[0].signal.aborted).toBe(false)
  })

  it('stops the run when nobody wants it any more', async () => {
    const { compute, runs } = fakeEngine()
    const store = createAllInStore(compute)
    const stop = store.want([spot('a')])
    await settle()
    stop()
    await settle()
    expect(runs[0].signal.aborted).toBe(true)
  })

  it('reports a failure to every reader and does not retry it on its own', async () => {
    const { compute, runs } = fakeEngine()
    const store = createAllInStore(compute)
    const stop = store.want([spot('a')])
    await settle()
    runs[0].fail('no module')
    await settle()
    expect(store.getSnapshot().error).toBe('no module')
    expect(runs).toHaveLength(1)
    // Asking again is what retries it; the error goes when the new run starts.
    stop()
    store.want([spot('a')])
    await settle()
    expect(runs).toHaveLength(2)
    expect(store.getSnapshot().error).toBeNull()
  })

  it('keeps what a failed run worked out before it failed', async () => {
    const { compute, runs } = fakeEngine()
    const store = createAllInStore(compute)
    store.want([spot('a'), spot('b')])
    await settle()
    runs[0].finish(['a'])
    runs[0].fail('worker died')
    await settle()
    expect(store.getSnapshot().shares.has('a@0')).toBe(true)
    expect(store.getSnapshot().shares.has('b@0')).toBe(false)
    expect(store.getSnapshot().error).toBe('worker died')
  })

  it('keeps a result that arrives after its run was stopped: it is right either way', async () => {
    const { compute, runs } = fakeEngine()
    const store = createAllInStore(compute)
    const stop = store.want([spot('a')])
    await settle()
    stop()
    await settle()
    expect(runs[0].signal.aborted).toBe(true)
    runs[0].finish()
    expect(store.getSnapshot().shares.has('a@0')).toBe(true)
  })

  it('keeps a hand seen from another account apart: the shares are in hero-first order', async () => {
    const { compute, runs } = fakeEngine()
    const store = createAllInStore(compute)
    // Account A's export: the hand, with A (seat 0) as the hero.
    const stopA = store.want([spot('a')])
    await settle()
    runs[0].finish()
    stopA()
    // Cleared, then account B's export: the same hand, with B (seat 1) as the hero.
    store.want([{ ...spot('a'), seats: [1, 0] }])
    await settle()
    // A's shares are not B's: the hand is worked out again, and both are kept.
    expect(runs).toHaveLength(2)
    runs[1].finish()
    expect([...store.getSnapshot().shares.keys()].sort()).toEqual(['a@0', 'a@1'])
  })

  it('asks for nothing where the browser cannot run the calculation', async () => {
    const { compute, runs } = fakeEngine()
    const store = createAllInStore(compute, false)
    store.want([spot('a')])
    await settle()
    expect(runs).toHaveLength(0)
  })
})
