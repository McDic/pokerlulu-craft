import { describe, expect, it } from 'vitest'
import type { RawStore } from './rawStore'
import { EMPTY_STORE, handIds, mergeStores } from './rawStore'
import { dayPayload } from '../test/fixtures'

const day = (date: string, ids: string[]) =>
  dayPayload(date, ids.map(id => ({ id, hole: 'AcAd', profit: 0 })))

const store = (days: Record<string, string[]>, logs: Record<string, unknown>): RawStore => ({
  days: new Map(Object.entries(days).map(([d, ids]) => [d, day(d, ids)])),
  logs: new Map(Object.entries(logs)),
})

describe('mergeStores', () => {
  it('counts new hands and new logs, and keeps the log already present', () => {
    const first = mergeStores(EMPTY_STORE, store({ '2026-12-01': ['a', 'b'] }, { a: 'log a' }))
    expect(first).toMatchObject({ newHands: 2, newLogs: 1 })

    // Hand b gains its log (a new log, not a new hand); hand c is new; a's log is not replaced.
    const second = mergeStores(first.store, store({ '2026-12-02': ['c'] }, { a: 'other', b: 'log b' }))
    expect(second).toMatchObject({ newHands: 1, newLogs: 1 })
    expect(second.store.logs.get('a')).toBe('log a')
    expect([...handIds(second.store)].sort()).toEqual(['a', 'b', 'c'])
  })

  it('keeps the copy of a day that lists more hands, whichever arrives first', () => {
    const partial = store({ '2026-12-01': ['a'] }, {})
    const full = store({ '2026-12-01': ['a', 'b', 'c'] }, {})
    const listed = (s: RawStore) => [...handIds(s)].sort()

    expect(listed(mergeStores(partial, full).store)).toEqual(['a', 'b', 'c'])
    expect(listed(mergeStores(full, partial).store)).toEqual(['a', 'b', 'c'])
    expect(mergeStores(full, partial).newHands).toBe(0)
  })

  it('changes neither input', () => {
    const a = store({ '2026-12-01': ['a'] }, { a: 1 })
    const b = store({ '2026-12-02': ['b'] }, { b: 2 })
    mergeStores(a, b)
    expect([...a.logs.keys()]).toEqual(['a'])
    expect([...b.days.keys()]).toEqual(['2026-12-02'])
  })
})
