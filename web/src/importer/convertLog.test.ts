import { describe, expect, it } from 'vitest'
import { assignPositions, convertLog } from './convertLog'
import type { Player } from '../format/handHistory'
import { ringLog } from '../test/fixtures'

const SIX = [
  { seat: 0, uid: 'u0', stack: 10_000 },
  { seat: 1, uid: 'u1', stack: 10_000 },
  { seat: 2, uid: 'hero', stack: 10_000, hand: ['As', 'Kd'] },
  { seat: 3, uid: 'u3', stack: 10_000 },
  { seat: 4, uid: 'u4', stack: 10_000 },
  { seat: 5, uid: 'u5', stack: 10_000 },
]

/** Button on seat 5: seat 0 is the small blind, seat 1 the big blind, seat 2 first to act. */
const BASE = { players: SIX, button: 5, sbSeat: 0, bbSeat: 1, sb: 50, bb: 100 }

describe('convertLog', () => {
  it('settles a raked pot: net, rake, and the stack check', () => {
    // Hero opens to 300, BB calls, flop: BB checks, hero bets 400, BB folds.
    // Pot: 50 (SB) + 300 + 300 + 400 = 1050; 400 uncalled comes back; 650 contested, 30 raked.
    const raw = ringLog({
      ...BASE,
      startBet: [50, 100, 0, 0, 0, 0],
      events: [
        ['bet', 2, 300, 'raise'],
        ['bet', 3, 0, 'fold'],
        ['bet', 4, 0, 'fold'],
        ['bet', 5, 0, 'fold'],
        ['bet', 0, 0, 'fold'],
        ['bet', 1, 200, 'call'],
        ['round', 'flop', [['Ah', '7c', '2d']]],
        ['bet', 1, 0, 'call'],
        ['bet', 2, 400, 'raise'],
        ['bet', 1, 0, 'fold'],
        ['bet', 2, 400, 'return'],
        ['win', [[2, 620]]],
        ['finish', [9_950, 9_700, 10_320, 10_000, 10_000, 10_000]],
      ],
    })
    const { hand, warnings } = convertLog('h1', raw, { heroUid: 'hero' })
    expect(warnings).toEqual([])
    expect(hand).not.toBeNull()
    const h = hand!

    expect(h.heroSeat).toBe(2)
    expect(h.posts).toEqual([
      { seat: 0, kind: 'sb', amount: 50 },
      { seat: 1, kind: 'bb', amount: 100 },
    ])
    expect(h.streets.preflop.map(a => [a.seat, a.kind, a.amount, a.total])).toEqual([
      [2, 'raise', 300, 300],
      [3, 'fold', 0, 0],
      [4, 'fold', 0, 0],
      [5, 'fold', 0, 0],
      [0, 'fold', 0, 50],
      [1, 'call', 200, 300],
    ])
    // A zero-chip "call" is a check; the first chips on a fresh street are a bet.
    expect(h.streets.flop.map(a => a.kind)).toEqual(['check', 'bet', 'fold'])
    expect(h.runs).toEqual([{ board: ['Ah', '7c', '2d'], winners: [2] }])

    const hero = h.results.find(r => r.seat === 2)!
    expect(hero).toEqual({ seat: 2, invested: 300, returned: 400, won: 620, net: 320 })
    expect(h.rake).toBe(30)
    expect(h.players.find(p => p.seat === 2)!.cards).toEqual(['As', 'Kd'])
    // Nobody showed, so nobody else's cards are known.
    expect(h.players.filter(p => p.seat !== 2).every(p => p.cards === null)).toBe(true)
  })

  it('flags a hand whose chips do not match the recorded stacks', () => {
    const raw = ringLog({
      ...BASE,
      startBet: [50, 100, 0, 0, 0, 0],
      events: [
        ['bet', 2, 0, 'fold'],
        ['bet', 3, 0, 'fold'],
        ['bet', 4, 0, 'fold'],
        ['bet', 5, 0, 'fold'],
        ['bet', 0, 0, 'fold'],
        ['bet', 1, 50, 'return'],
        ['win', [[1, 100]]],
        // Seat 1 should end on 10,050; the log says 10,500.
        ['finish', [9_950, 10_500, 10_000, 10_000, 10_000, 10_000]],
      ],
    })
    const { warnings } = convertLog('h2', raw, { heroUid: 'hero' })
    expect(warnings.map(w => w.code)).toEqual(['stackMismatch'])
    expect(warnings[0].detail).toContain('seat 1')
  })

  it('classifies straddles, entry posts and antes', () => {
    const raw = ringLog({
      ...BASE,
      // Seat 2 straddles to 200; seat 4 just sat down and posts a big blind to play now.
      startBet: [50, 100, 200, 0, 100, 0],
      antes: [10, 10, 10, 10, 10, 10],
      events: [
        ['bet', 3, 0, 'fold'],
        ['bet', 4, 100, 'call'],
        ['bet', 5, 0, 'fold'],
        ['bet', 0, 0, 'fold'],
        ['bet', 1, 0, 'fold'],
        ['bet', 2, 0, 'call'],
        ['round', 'flop', [['2c', '3c', '4c']]],
      ],
    })
    const { hand } = convertLog('h3', raw, { heroUid: 'hero' })
    expect(hand!.posts.filter(p => p.kind !== 'ante')).toEqual([
      { seat: 0, kind: 'sb', amount: 50 },
      { seat: 1, kind: 'bb', amount: 100 },
      { seat: 2, kind: 'straddle', amount: 200 },
      { seat: 4, kind: 'post', amount: 100 },
    ])
    expect(hand!.posts.filter(p => p.kind === 'ante')).toHaveLength(6)
    // The poster's 100 is live: calling the straddle costs them 100 more, to 200 total.
    expect(hand!.streets.preflop[1]).toMatchObject({ seat: 4, kind: 'call', amount: 100, total: 200 })
    // The straddler, already in for 200, checks.
    expect(hand!.streets.preflop[5]).toMatchObject({ seat: 2, kind: 'check' })
  })

  it('reads an all-in sent as "call" as a raise when it puts in more than the bet', () => {
    const raw = ringLog({
      ...BASE,
      players: SIX.map(p => (p.seat === 3 ? { ...p, stack: 1_000 } : p)),
      startBet: [50, 100, 0, 0, 0, 0],
      events: [
        ['bet', 2, 300, 'raise'],
        ['bet', 3, 1_000, 'call'],
      ],
    })
    const { hand } = convertLog('h4', raw, { heroUid: 'hero' })
    expect(hand!.streets.preflop[1]).toMatchObject({ seat: 3, kind: 'raise', total: 1_000, allIn: true })
  })

  it('keeps both boards of a hand run twice, and shown cards', () => {
    const raw = ringLog({
      ...BASE,
      startBet: [50, 100, 0, 0, 0, 0],
      events: [
        ['bet', 2, 10_000, 'raise'],
        ['bet', 3, 0, 'fold'],
        ['bet', 4, 0, 'fold'],
        ['bet', 5, 0, 'fold'],
        ['bet', 0, 0, 'fold'],
        ['bet', 1, 9_900, 'call'],
        [
          'round',
          'flop',
          [
            ['Kh', '7c', '2d'],
            ['Kh', '7c', '2d'],
          ],
          [{ uid: 'u1', cards: ['Qs', 'Qd'] }],
        ],
        [
          'round',
          'river',
          [
            ['Kh', '7c', '2d', '5s', '9h'],
            ['Kh', '7c', '2d', 'Qc', '3h'],
          ],
        ],
        [
          'win',
          [
            [2, 10_000],
            [1, 10_000],
          ],
          [
            [0, [2]],
            [1, [1]],
          ],
        ],
      ],
    })
    const { hand } = convertLog('h5', raw, { heroUid: 'hero' })
    expect(hand!.runs).toEqual([
      { board: ['Kh', '7c', '2d', '5s', '9h'], winners: [2] },
      { board: ['Kh', '7c', '2d', 'Qc', '3h'], winners: [1] },
    ])
    expect(hand!.players.find(p => p.seat === 1)!.cards).toEqual(['Qs', 'Qd'])
    expect(hand!.rake).toBe(50)
  })

  it("credits a run-twice side-pot payout missing from Pokerlulu's winner log, from the stacks", () => {
    // Seat 0 is all in for 1,000; seats 1 and 2 build a 1,000 side pot; seat 2 folds the flop, so
    // seat 1 wins the side pot uncontested. The main pot is run twice. As on Pokerlulu, the winner
    // log holds the side pot's first-run half (500 less 2% rake) but not its second half (500,
    // paid unraked), which only the final stack shows.
    const raw = ringLog({
      players: [
        { seat: 0, uid: 'short', stack: 1_000 },
        { seat: 1, uid: 'deep', stack: 10_000 },
        { seat: 2, uid: 'hero', stack: 10_000, hand: ['As', 'Kd'] },
      ],
      button: 0, sbSeat: 1, bbSeat: 2, sb: 50, bb: 100,
      startBet: [0, 50, 100],
      events: [
        ['bet', 0, 1_000, 'raise'],
        ['bet', 1, 1_450, 'raise'],
        ['bet', 2, 1_400, 'call'],
        ['round', 'flop', [['Kh', '7c', '2d'], ['Kh', '7c', '2d']]],
        ['bet', 1, 2_000, 'raise'],
        ['bet', 2, 0, 'fold'],
        ['bet', 1, 2_000, 'return'],
        ['round', 'river', [['Kh', '7c', '2d', '5s', '9h'], ['Kh', '7c', '2d', 'Qc', '3h']]],
        ['win', [[0, 1_470], [1, 1_960]], [[0, [0]], [1, [1]], [0, [1]]]],
        ['finish', [1_470, 10_960, 8_500]],
      ],
    })
    const { hand, warnings } = convertLog('h9', raw, { heroUid: 'hero' })
    expect(warnings.map(w => w.code)).toEqual(['unloggedPayout'])
    expect(warnings[0].detail).toContain('seat 1: 500')
    expect(hand!.results.find(r => r.seat === 1)).toMatchObject({ won: 2_460, net: 960 })
    // 2% of the 3,000 main pot plus 2% of the logged 500: the unlogged half paid no rake.
    expect(hand!.rake).toBe(70)
  })

  it("checks the pot, runs and board against Pokerlulu's summary row", () => {
    const raw = ringLog({
      ...BASE,
      startBet: [50, 100, 0, 0, 0, 0],
      events: [
        ['bet', 2, 300, 'raise'],
        ['bet', 3, 0, 'fold'],
        ['bet', 4, 0, 'fold'],
        ['bet', 5, 0, 'fold'],
        ['bet', 0, 0, 'fold'],
        ['bet', 1, 200, 'call'],
        ['round', 'flop', [['Ah', '7c', '2d']]],
        ['bet', 1, 0, 'call'],
        ['bet', 2, 0, 'call'],
        ['round', 'turn', [['Ah', '7c', '2d', '9s']]],
        ['bet', 1, 0, 'fold'],
        ['win', [[2, 637]]],
      ],
    })
    const summary = {
      id: 'h10', day: '2026-12-01', gameId: 'game-1', tableIdx: 1, tableNo: 7, tableKind: null,
      handNum: 42, at: null, position: 'UTG', hole: ['As', 'Kd'], board: ['Ah', '7c', '2d', '9s'],
      sb: 50, bb: 100, pot: 650, runs: 1, profit: 337, ev: 337, equity: null,
    }
    expect(convertLog('h10', raw, { heroUid: 'hero', summary }).warnings).toEqual([])

    const wrong = { ...summary, pot: 700, board: ['Ah', '7c', '2d', '9h'] }
    const details = convertLog('h10', raw, { heroUid: 'hero', summary: wrong }).warnings.map(w => w.detail)
    expect(details).toEqual(['pot: ours 650, Pokerlulu 700', 'board: ours Ah7c2d9s, Pokerlulu Ah7c2d9h'])
  })

  it('finds the hero by hole cards when the uid is not known', () => {
    const raw = ringLog({ ...BASE, startBet: [50, 100, 0, 0, 0, 0], events: [] })
    const summary = {
      id: 'h6', day: '2026-12-01', gameId: 'game-1', tableIdx: 1, tableNo: 7, tableKind: null,
      handNum: 42, at: null, position: 'UTG', hole: ['Kd', 'As'], board: null, sb: 50, bb: 100, pot: null, runs: 1,
      profit: 0, ev: 0, equity: null,
    }
    const { hand } = convertLog('h6', raw, { summary })
    expect(hand!.heroSeat).toBe(2)
    expect(hand!.tableNo).toBe(7)
  })

  it('reports unknown events and labels instead of skipping them silently', () => {
    const raw = ringLog({
      ...BASE,
      startBet: [50, 100, 0, 0, 0, 0],
      events: [
        ['raw', 'mysteryCmd', {}],
        ['bet', 2, 300, 'shove-ish'],
      ],
    })
    const { warnings } = convertLog('h7', raw, { heroUid: 'hero' })
    expect(warnings.map(w => w.code).sort()).toEqual(['unknownAction', 'unknownCommand'])
  })

  it('rejects a log without a start event', () => {
    const { hand, warnings } = convertLog('h8', { log: [{ cmd: 'player', data: { playerInfo: [] } }] })
    expect(hand).toBeNull()
    expect(warnings[0].code).toBe('logUnreadable')
  })
})

describe('assignPositions', () => {
  const seats = (n: number): Player[] =>
    Array.from({ length: n }, (_, seat) => ({
      seat, uid: `u${seat}`, name: '', position: null, stack: 0, cards: null,
    }))

  it('names a full nine-handed table', () => {
    const p = seats(9)
    assignPositions(p, 8, 0, 1)
    expect(p.map(x => x.position)).toEqual(['SB', 'BB', 'UTG', 'UTG+1', 'UTG+2', 'LJ', 'HJ', 'CO', 'BTN'])
  })

  it('names six-handed from the button back', () => {
    const p = seats(6)
    assignPositions(p, 2, 3, 4)
    expect(p.map(x => x.position)).toEqual(['HJ', 'CO', 'BTN', 'SB', 'BB', 'LJ'])
  })

  it('calls the heads-up button BTN', () => {
    const p = seats(2)
    assignPositions(p, 0, 0, 1)
    expect(p.map(x => x.position)).toEqual(['BTN', 'BB'])
  })
})
