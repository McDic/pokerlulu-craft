import { describe, expect, it } from 'vitest'
import { creditUnloggedPayout, parseHand, splitHands } from './handText'
import { ENTRY_POST, JACKPOT, RUN_TWICE_SIDE_POT, SHOWDOWN, TWO_MAX, sessionFile } from '../test/sampleHands'

const parse = (text: string) => parseHand(text, '홀덤 1_261201_2100.txt')
const codes = (text: string) => parse(text).warnings.map(w => w.code)

describe('parseHand', () => {
  it('settles a raked pot seat by seat, with positions, actions and shown cards', () => {
    const { hand, warnings, excluded } = parse(SHOWDOWN)
    expect(warnings).toEqual([])
    expect(excluded).toBeNull()
    expect(hand).toMatchObject({
      id: '1000000000000000001',
      startedAt: Date.UTC(2026, 11, 1, 12, 0, 0),
      table: '홀덤 1',
      maxSeats: 6,
      source: '홀덤 1_261201_2100.txt',
      sb: 50,
      bb: 100,
      buttonSeat: 2,
      heroSeat: 2,
      board: ['2c', '5d', '9h', 'Js', '3s'],
      rake: 69,
      jackpotFee: 0,
    })
    expect(hand!.players.map(p => [p.seat, p.name, p.position, p.cards?.join('') ?? null])).toEqual([
      [1, 'Player1', 'BB', '7h7s'],
      [2, '룰루짱', 'BTN', 'AcAd'],
      [3, 'Player3', 'SB', null],
    ])
    expect(hand!.posts).toEqual([
      { seat: 3, kind: 'sb', amount: 50 },
      { seat: 1, kind: 'bb', amount: 100 },
    ])
    expect(hand!.streets.preflop).toEqual([
      { seat: 2, kind: 'raise', amount: 300, total: 300, allIn: false },
      { seat: 3, kind: 'fold', amount: 0, total: 50, allIn: false },
      { seat: 1, kind: 'call', amount: 200, total: 300, allIn: false },
    ])
    expect(hand!.streets.flop.map(a => `${a.seat}:${a.kind}:${a.amount}`)).toEqual(['1:check:0', '2:bet:400', '1:call:400'])
    expect(hand!.streets.river.map(a => `${a.seat}:${a.kind}:${a.amount}`)).toEqual(['1:bet:1000', '2:call:1000'])
    expect(hand!.results).toEqual([
      { seat: 1, invested: 1_700, returned: 0, won: 0, net: -1_700, jackpot: 0 },
      { seat: 2, invested: 1_700, returned: 0, won: 3_381, net: 1_681, jackpot: 0 },
      { seat: 3, invested: 50, returned: 0, won: 0, net: -50, jackpot: 0 },
    ])
  })

  it('takes the big blind from the summary when someone posts to come in, and handles a dead small blind', () => {
    const { hand, warnings } = parse(ENTRY_POST)
    expect(warnings).toEqual([])
    expect(hand!.posts).toEqual([
      { seat: 5, kind: 'bb', amount: 100 },
      { seat: 1, kind: 'post', amount: 100 },
    ])
    expect(hand!.players.map(p => p.position)).toEqual(['HJ', 'CO', 'BTN', 'BB'])
    expect(hand!.streets.preflop[0]).toMatchObject({ seat: 1, kind: 'check', total: 100 })
    const hero = hand!.results.find(r => r.seat === 2)!
    expect(hero).toMatchObject({ invested: 100, returned: 200, won: 300, net: 200 })
    expect(hand!.rake).toBe(0)
  })

  it('leaves 2-max tables out without reading further', () => {
    expect(parse(TWO_MAX)).toEqual({ id: '1000000000000000003', hand: null, excluded: 'twoMaxTable', warnings: [] })
  })

  it('leaves out games other than no-limit hold\u2019em, and says so', () => {
    const plo = parse(SHOWDOWN.replace("Hold'em No Limit", 'Omaha Pot Limit'))
    expect(plo.excluded).toBe('otherGame')
    expect(plo.warnings).toMatchObject([{ code: 'otherGame', detail: 'Omaha Pot Limit' }])
  })

  it('takes the jackpot fee out of the pot like rake, and keeps the payout apart from net', () => {
    const { hand, warnings } = parse(JACKPOT)
    expect(warnings).toEqual([])
    expect(hand!.rake).toBe(25)
    expect(hand!.jackpotFee).toBe(19)
    expect(hand!.board).toEqual(['7d', '7h', '2s', 'Kc'])
    expect(hand!.results.find(r => r.seat === 3)).toEqual({
      seat: 3,
      invested: 600,
      returned: 600,
      won: 1_206,
      net: 606,
      jackpot: 50_000,
    })
  })

  it('credits the second run of an uncontested side pot, which the text leaves out', () => {
    const { hand, warnings } = parse(RUN_TWICE_SIDE_POT)
    expect(warnings).toMatchObject([{ code: 'unloggedPayout', detail: '룰루짱: 500 paid but not in the text' }])
    expect(hand!.results.find(r => r.seat === 2)).toMatchObject({ invested: 1_000, won: 1_725, net: 725 })
    expect(hand!.streets.preflop[1]).toMatchObject({ seat: 1, kind: 'call', amount: 450, total: 500, allIn: true })
  })

  it('reads a nickname with spaces, colons and brackets like any other', () => {
    const odd = 'Lulu: [VIP] (1)'
    const { hand, warnings } = parse(SHOWDOWN.replaceAll('룰루짱', odd))
    expect(warnings).toEqual([])
    expect(hand!.players[1]).toMatchObject({ seat: 2, name: odd, position: 'BTN' })
    expect(hand!.results[1].net).toBe(1_681)
  })

  it('flags a pot the chips do not add up to', () => {
    expect(codes(SHOWDOWN.replace('Total pot 3,450 | Rake 69', 'Total pot 3,500 | Rake 69'))).toEqual([
      'potMismatch',
      'payoutMismatch',
    ])
  })

  it('flags a summary that disagrees with the hand', () => {
    const w = parse(SHOWDOWN.replace('Seat 3: Player3 (small blind) folded before Flop', 'Seat 3: Player3 (small blind) folded on the Flop')).warnings
    expect(w).toMatchObject([{ code: 'summaryMismatch', detail: 'seat 3 folded: summary flop' }])
    expect(codes(SHOWDOWN.replace('and won (3,381)', 'and won (3,380)'))).toEqual(['summaryMismatch'])
    expect(codes(SHOWDOWN.replace('Board [2c 5d 9h Js 3s]', 'Board [2c 5d 9h Js 4s]'))).toEqual(['summaryMismatch'])
  })

  it('flags wording that contradicts the chips', () => {
    expect(codes(SHOWDOWN.replace('룰루짱: calls 1,000', '룰루짱: calls 1,000 and is all-in'))).toEqual(['actionMismatch'])
    expect(codes(SHOWDOWN.replace('룰루짱: raises 200 to 300', '룰루짱: raises 250 to 300'))).toEqual(['actionMismatch'])
  })

  it('flags a line it does not understand instead of skipping it quietly', () => {
    const w = parse(SHOWDOWN.replace('Player3: folds', 'Player3: folds\nPlayer3: says gg')).warnings
    expect(w).toMatchObject([{ code: 'unknownLine', detail: 'Player3: says gg' }])
  })

  it('drops a hand with no cards dealt to the hero', () => {
    const { hand, warnings } = parse(SHOWDOWN.replace('Dealt to 룰루짱 [Ac Ad]\n', ''))
    expect(hand).toBeNull()
    expect(warnings.map(w => w.code)).toEqual(['heroNotFound'])
  })

  it('reports a hand it cannot read, with what it found', () => {
    expect(parse('PokerLulu Hand #5: something else').warnings).toMatchObject([{ code: 'handUnreadable' }])
    expect(parse(SHOWDOWN.replace('*** SUMMARY ***', '')).warnings).toMatchObject([
      { code: 'handUnreadable', handId: '1000000000000000001', detail: 'no summary' },
    ])
  })
})

describe('splitHands', () => {
  it('splits a session file at each hand, whatever its line endings', () => {
    const text = '\uFEFF' + sessionFile(SHOWDOWN, ENTRY_POST).replace(/\n/g, '\r\n')
    const { blocks, stray } = splitHands(text)
    expect(blocks).toEqual([SHOWDOWN, ENTRY_POST])
    expect(stray).toBe(0)
  })

  it('counts lines before the first hand', () => {
    expect(splitHands('hello\n\n' + SHOWDOWN).stray).toBe(1)
  })
})

describe('creditUnloggedPayout', () => {
  it('only credits a gap that fits a pot one player still in had to themself', () => {
    const invested = new Map([
      [1, 500],
      [2, 1_000],
      [3, 1_000],
    ])
    expect(creditUnloggedPayout(500, invested, new Set([3]))).toEqual({ seat: 2, amount: 500 })
    expect(creditUnloggedPayout(1_500, invested, new Set([3]))).toBeNull()
    // Nobody alone in a pot: both side-pot players are still in.
    expect(creditUnloggedPayout(500, invested, new Set())).toBeNull()
  })
})
