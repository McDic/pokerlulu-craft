import { describe, expect, it } from 'vitest'
import type { AllInResult } from '../analysis/allIn'
import type { HeroHand } from '../analysis/heroResults'
import type { Action, Player } from '../format/handHistory'
import i18n from '../i18n'
import { testHand } from '../test/hands'
import { buildProfitFigure, chipUnit, roundToSum } from './profitGraph'

function entry(id: string, net: number, rakePaid = 0): HeroHand {
  return { hand: testHand({ id }), net, rakePaid, jackpotFeePaid: 0, jackpot: 0 }
}

describe('profit graph, all-in EV view', () => {
  const heroes = [entry('a', 500), entry('b', -100), entry('c', -300)]
  const last = (fig: ReturnType<typeof buildProfitFigure>, name: string) => {
    const trace = fig.traces.find(d => d.name === name) as { y: number[] } | undefined
    return trace?.y[trace.y.length - 1]
  }

  it('replaces all-in hands with their EV', () => {
    const allIn = new Map<string, AllInResult>([
      ['a', { ev: 210, equity: 0.6, shareWon: 0 }],
      ['c', { ev: 90, equity: 0.55, shareWon: 0 }],
    ])
    const fig = buildProfitFigure(heroes, 'bb', i18n.t, 'ev', allIn)
    expect(last(fig, 'Net won (rebuilt)')).toBe(1)
    // 2.1 + (−1, not an all-in) + 0.9
    expect(last(fig, 'All-in EV (rebuilt)')).toBe(2)
    // The two lines, and the tooltip's date-and-stakes row.
    expect(fig.traces).toHaveLength(3)
    expect(fig.layout.showlegend).toBe(true)
  })

  it('draws no EV line until the equity is worked out', () => {
    const fig = buildProfitFigure(heroes, 'bb', i18n.t, 'ev', null)
    expect(last(fig, 'All-in EV (rebuilt)')).toBeUndefined()
    expect(last(fig, 'Net won (rebuilt)')).toBe(1)
    // One line: no legend, though Plotly would count the context trace as a second.
    expect(fig.layout.showlegend).toBe(false)
  })

  it('names each line, so a line hidden from the legend stays the one hidden when the EV line arrives', () => {
    const uids = (fig: ReturnType<typeof buildProfitFigure>) => fig.traces.map(d => (d as { uid: string }).uid)
    expect(uids(buildProfitFigure(heroes, 'bb', i18n.t, 'ev', null))).toEqual(['context', 'net'])
    const allIn = new Map<string, AllInResult>([['a', { ev: 210, equity: 0.6, shareWon: 0 }]])
    expect(uids(buildProfitFigure(heroes, 'bb', i18n.t, 'ev', allIn))).toEqual(['context', 'ev', 'net'])
  })
})

describe('profit graph, rake view', () => {
  type Trace = { name: string; y: number[]; customdata: string[][] }
  const trace = (fig: ReturnType<typeof buildProfitFigure>, name: string) =>
    fig.traces.find(d => d.name === name) as unknown as Trace

  it('draws the net line, and the line before rake with the rake given back', () => {
    const fig = buildProfitFigure([entry('a', 480, 20), entry('b', -100)], 'bb', i18n.t)
    expect(trace(fig, 'Net won (rebuilt)').y).toEqual([4.8, 3.8])
    expect(trace(fig, 'Before rake (rebuilt)').y).toEqual([5, 4])
    expect(fig.traces).toHaveLength(3)
  })

  it('shows every line at the hovered hand in one tooltip, headed by its date and stakes', () => {
    const fig = buildProfitFigure([entry('a', 480, 20), entry('b', -100)], 'bb', i18n.t, 'rake', null, 'en')
    expect(fig.layout.hovermode).toBe('x unified')
    const title = (fig.layout.xaxis as { unifiedhovertitle?: { text: string } }).unifiedhovertitle?.text
    expect(title).toBe('Hand %{x:,}')
    // The context row comes first, draws nothing and stays out of the legend; on a hidden axis
    // of its own, so it does not hold the y axis open for a line the legend has hidden.
    const context = fig.traces[0] as { mode: string; showlegend: boolean; customdata: string[][]; hovertemplate: string }
    expect(context).toMatchObject({ mode: 'none', showlegend: false, yaxis: 'y2' })
    expect(fig.layout.yaxis2).toMatchObject({ overlaying: 'y', visible: false })
    expect(context.customdata[0][1]).toBe('50/100')
    expect(context.hovertemplate).toContain('%{customdata[1]}')
    // Each line's row: its running total, then what this hand added to it.
    expect(trace(fig, 'Before rake (rebuilt)').customdata).toEqual([
      ['(this hand +5.00)', '5.00'],
      ['(this hand -1.00)', '4.00'],
    ])
    // On a phone each row wraps after the line's name, so the tooltip is no wider than the chart.
    const row = (f: typeof fig) => (f.traces[1] as { hovertemplate: string }).hovertemplate
    expect(row(fig)).not.toContain('<br>')
    const narrow = buildProfitFigure([entry('a', 480, 20)], 'bb', i18n.t, 'rake', null, 'en', true)
    expect(row(narrow)).toMatch(/^Before rake \(rebuilt\):<br><b>/)
  })

  it('counts a chip axis in the unit the language writes big numbers in, with exact tooltips', () => {
    const big = (id: string, net: number): HeroHand => {
      const e = entry(id, net)
      return { ...e, hand: { ...e.hand, sb: 25_000_000, bb: 50_000_000 } }
    }
    const timeline = [big('a', 150_000_000_000), big('b', 37_654_321_000)]
    const en = buildProfitFigure(timeline, 'chips', i18n.t, 'rake', null, 'en')
    expect(en.layout.yaxis?.ticksuffix).toBe('B')
    const [first, second] = trace(en, 'Net won (rebuilt)').y
    expect(first).toBe(150)
    expect(second).toBeCloseTo(187.654321, 9)
    expect(trace(en, 'Net won (rebuilt)').customdata[1]).toEqual(['(this hand +37,654,321,000)', '187,654,321,000'])
    expect((en.traces[0] as { customdata: string[][] }).customdata[1][1]).toBe('25M/50M')

    const ko = buildProfitFigure(timeline, 'chips', i18n.t, 'rake', null, 'ko')
    expect(ko.layout.yaxis?.ticksuffix).toBe('억')
    expect(trace(ko, 'Net won (rebuilt)').y[1]).toBeCloseTo(1876.54321, 4)
    expect((ko.traces[0] as { customdata: string[][] }).customdata[1][1]).toBe('2500만/5000만')

    // In bb the axis is plain, and the tooltip keeps two decimals.
    const bb = buildProfitFigure(timeline, 'bb', i18n.t, 'rake', null, 'en')
    expect(bb.layout.yaxis?.ticksuffix).toBe('')
    expect(trace(bb, 'Net won (rebuilt)').customdata[1]).toEqual(['(this hand +753.09)', '3,753.09'])
  })
})

describe('profit graph, showdown view', () => {
  it('gives both lines a point at every hand, adding up to the net line', () => {
    // Heads-up: the hand reaches showdown unless someone folds. a and c do, b does not.
    const players = [1, 2].map((seat): Player => ({ seat, name: `Player${seat}`, position: null, stack: 10_000, cards: null }))
    const fold: Action = { seat: 1, kind: 'fold', amount: 0, total: 0, allIn: false }
    const played = (id: string, net: number, showdown: boolean): HeroHand => ({
      ...entry(id, net),
      hand: testHand({ id, players, streets: { preflop: showdown ? [] : [fold], flop: [], turn: [], river: [] } }),
    })
    // d is a chop at showdown: it wins nothing, but it is still the showdown line's hand.
    const fig = buildProfitFigure(
      [played('a', 300, true), played('b', -100, false), played('c', 200, true), played('d', 0, true)],
      'bb',
      i18n.t,
      'showdown'
    )
    const line = (name: string) => fig.traces.find(d => d.name === name) as unknown as { y: number[]; customdata: string[][] }
    expect(line('Showdown').y).toEqual([3, 3, 5, 5])
    expect(line('Non-showdown').y).toEqual([0, -1, -1, -1])
    expect(line('Net won (rebuilt)').y).toEqual([3, 2, 4, 4])
    // A row says what the hand added only on the line the hand is in.
    const thisHand = (name: string) => line(name).customdata.map(([hand]) => hand)
    expect(thisHand('Showdown')).toEqual(['(this hand +3.00)', '', '(this hand +2.00)', '(this hand 0.00)'])
    expect(thisHand('Non-showdown')).toEqual(['', '(this hand -1.00)', '', ''])
  })

  it('rounds the two lines together, so they add up to the net line to the cent', () => {
    // At 500/1,000, −334 is −0.334 bb: each line alone rounds to −0.33, but the net is −0.668, −0.67.
    const players = [1, 2].map((seat): Player => ({ seat, name: `Player${seat}`, position: null, stack: 10_000, cards: null }))
    const fold: Action = { seat: 1, kind: 'fold', amount: 0, total: 0, allIn: false }
    const played = (id: string, showdown: boolean): HeroHand => ({
      ...entry(id, -334),
      hand: testHand({ id, sb: 500, bb: 1_000, players, streets: { preflop: showdown ? [] : [fold], flop: [], turn: [], river: [] } }),
    })
    const fig = buildProfitFigure([played('a', true), played('b', false)], 'bb', i18n.t, 'showdown')
    const line = (name: string) => fig.traces.find(d => d.name === name) as unknown as { y: number[]; customdata: string[][] }
    const net = line('Net won (rebuilt)').y
    expect(net).toEqual([-0.33, -0.67])
    // The non-showdown line keeps its own rounding; the showdown line takes the cent left over,
    // even on a hand that is not its own.
    expect(line('Non-showdown').y).toEqual([0, -0.33])
    expect(line('Showdown').y).toEqual([-0.33, -0.34])
    line('Showdown').y.forEach((y, i) => expect(y + line('Non-showdown').y[i]).toBeCloseTo(net[i], 10))
    // The tooltip's running totals are the drawn values.
    const totals = (name: string) => line(name).customdata.map(row => row[1])
    expect(totals('Net won (rebuilt)')).toEqual(['-0.33', '-0.67'])
    expect(Number(totals('Showdown')[1]) + Number(totals('Non-showdown')[1])).toBeCloseTo(-0.67, 10)
  })
})

describe('profit graph, by-street view', () => {
  // Heads-up, the hero in seat 1 as the big blind and seat 2 on the button.
  const players = [1, 2].map((seat): Player => ({ seat, name: `Player${seat}`, position: null, stack: 10_000, cards: null }))
  const act = (seat: number, kind: Action['kind'], amount = 0): Action => ({ seat, kind, amount, total: amount, allIn: false })
  const played = (id: string, net: number, streets: Partial<Record<'preflop' | 'flop' | 'turn' | 'river', Action[]>>): HeroHand => ({
    ...entry(id, net),
    hand: testHand({ id, players, streets: { preflop: [], flop: [], turn: [], river: [], ...streets } }),
  })
  const limped = [act(2, 'call', 50), act(1, 'check')]
  const heroes = [
    played('walk', 50, { preflop: [act(2, 'fold')] }),
    played('blind', -100, { preflop: [act(2, 'raise', 300), act(1, 'fold')] }),
    played('threeBet', 300, { preflop: [act(2, 'raise', 300), act(1, 'raise', 900), act(2, 'fold')] }),
    played('showdown', 700, { preflop: limped }),
    played('flopFold', -300, { preflop: limped, flop: [act(1, 'check'), act(2, 'bet', 200), act(1, 'fold')] }),
    played('riverWin', 900, { preflop: limped, flop: [act(1, 'bet', 100), act(2, 'call', 100)], river: [act(1, 'bet', 600), act(2, 'fold')] }),
  ]
  type Line = { uid: string; y: number[]; customdata: string[][] }
  const fig = buildProfitFigure(heroes, 'bb', i18n.t, 'streets')
  const lines = fig.traces.slice(1) as unknown as Line[]
  const line = (uid: string) => lines.find(l => l.uid === uid)!

  it('draws a line per street, then the non-showdown line they add up to', () => {
    expect(lines.map(l => l.uid)).toEqual(['end-blinds', 'end-preflop', 'end-flop', 'end-turn', 'end-river', 'nonShowdown'])
    expect(line('end-blinds').y).toEqual([0.5, -0.5, -0.5, -0.5, -0.5, -0.5])
    expect(line('end-preflop').y).toEqual([0, 0, 3, 3, 3, 3])
    expect(line('end-flop').y).toEqual([0, 0, 0, 0, -3, -3])
    expect(line('end-turn').y).toEqual([0, 0, 0, 0, 0, 0])
    expect(line('end-river').y).toEqual([0, 0, 0, 0, 0, 9])
    // The showdown hand is in none of them.
    expect(line('nonShowdown').y).toEqual([0.5, -0.5, 2.5, 2.5, -0.5, 8.5])
    const parts = lines.slice(0, 5)
    line('nonShowdown').y.forEach((total, i) => expect(parts.reduce((s, l) => s + l.y[i], 0)).toBeCloseTo(total, 9))
    // A row says what the hand added only on the line the hand is in.
    expect(line('end-preflop').customdata.map(([hand]) => hand)).toEqual(['', '', '(this hand +3.00)', '', '', ''])
    expect(fig.caption).toHaveLength(2)
  })

  it("splits each street's hands into the hero's folds and the pots everyone else folded", () => {
    expect(fig.streets).toEqual([
      { part: 'blinds', othersFolded: { hands: 1, amount: 0.5 }, heroFolded: { hands: 1, amount: -1 } },
      { part: 'preflop', othersFolded: { hands: 1, amount: 3 }, heroFolded: { hands: 0, amount: 0 } },
      { part: 'flop', othersFolded: { hands: 0, amount: 0 }, heroFolded: { hands: 1, amount: -3 } },
      { part: 'turn', othersFolded: { hands: 0, amount: 0 }, heroFolded: { hands: 0, amount: 0 } },
      { part: 'river', othersFolded: { hands: 1, amount: 9 }, heroFolded: { hands: 0, amount: 0 } },
    ])
    expect(buildProfitFigure(heroes, 'chips', i18n.t, 'streets').streets?.[4].othersFolded).toEqual({ hands: 1, amount: 900 })
    // Only this view has the table.
    expect(buildProfitFigure(heroes, 'bb', i18n.t, 'showdown').streets).toBeUndefined()
  })
})

describe('profit graph, rounding to the cent', () => {
  const players = [1, 2].map((seat): Player => ({ seat, name: `Player${seat}`, position: null, stack: 10_000, cards: null }))
  const act = (seat: number, kind: Action['kind'], amount = 0): Action => ({ seat, kind, amount, total: amount, allIn: false })
  const limped = [act(2, 'call', 500), act(1, 'check')]
  const ends = {
    showdown: { preflop: limped },
    blinds: { preflop: [act(2, 'raise', 3_000), act(1, 'fold')] },
    flop: { preflop: limped, flop: [act(1, 'check'), act(2, 'bet', 2_000), act(1, 'fold')] },
  }
  const at = (id: string, net: number, bb: number, end: keyof typeof ends): HeroHand => ({
    ...entry(id, net),
    hand: testHand({ id, players, sb: bb / 2, bb, streets: { flop: [], turn: [], river: [], ...ends[end] } }),
  })
  type Line = { uid: string; y: number[]; customdata: string[][] }
  const linesOf = (heroes: HeroHand[], view: 'rake' | 'showdown' | 'streets') =>
    buildProfitFigure(heroes, 'bb', i18n.t, view).traces.slice(1) as unknown as Line[]
  const uid = (lines: Line[], id: string) => lines.find(l => l.uid === id)!
  const cents = (v: number) => Math.round(v * 100)

  it('rounds a half cent away from zero, as the tooltip does, and never draws -0', () => {
    // -0.125 bb and -0.005 bb, both at showdown.
    for (const view of ['rake', 'showdown'] as const) {
      const lines = linesOf([at('a', -125, 1_000, 'showdown'), at('b', -5, 1_000, 'showdown')], view)
      expect(uid(lines, 'net').y).toEqual([-0.13, -0.13])
      expect(uid(lines, 'net').customdata.map(row => row[1])).toEqual(['-0.13', '-0.13'])
    }
    const lines = linesOf([at('a', -5, 1_000, 'showdown')], 'showdown')
    expect(uid(lines, 'net').customdata[0][1]).toBe('-0.01')
    expect(uid(lines, 'showdown').customdata[0][1]).toBe('-0.01')
    expect(Object.is(uid(lines, 'nonShowdown').y[0], -0)).toBe(false)
  })

  it('keeps every split adding up and every line within a cent, in both views, on random hands', () => {
    // A seeded generator (mulberry32), so a failure can be replayed.
    let seed = 20261218
    const random = () => {
      seed = (seed + 0x6d2b79f5) | 0
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
    const kinds = Object.keys(ends) as Array<keyof typeof ends>
    const hands = Array.from({ length: 400 }, (_, i) => {
      const bb = [1_000, 3_000, 7_000][Math.floor(random() * 3)]
      return at(`h${i}`, Math.round((random() - 0.5) * 20 * bb), bb, kinds[Math.floor(random() * 3)])
    })
    const showdownView = linesOf(hands, 'showdown')
    const streetsView = linesOf(hands, 'streets')
    // The exact running totals, worked out here on their own.
    let exactShowdown = 0
    let exactNonShowdown = 0
    hands.forEach((h, i) => {
      const amount = h.net / h.hand.bb
      if (h.hand.streets.flop.length === 0 && h.hand.streets.preflop.at(-1)?.kind !== 'fold') exactShowdown += amount
      else exactNonShowdown += amount
      const [net, showdown, nonShowdown] = ['net', 'showdown', 'nonShowdown'].map(id => uid(showdownView, id))
      expect(cents(showdown.y[i]) + cents(nonShowdown.y[i])).toBe(cents(net.y[i]))
      expect(Number(showdown.customdata[i][1]) + Number(nonShowdown.customdata[i][1])).toBeCloseTo(Number(net.customdata[i][1]), 9)
      expect(Math.abs(showdown.y[i] - exactShowdown)).toBeLessThanOrEqual(0.01 + 1e-9)
      expect(Math.abs(nonShowdown.y[i] - exactNonShowdown)).toBeLessThanOrEqual(0.005 + 1e-9)
      // The same non-showdown line in the by-street view, which its parts add up to.
      const streetsLine = uid(streetsView, 'nonShowdown')
      expect(streetsLine.y[i]).toBe(nonShowdown.y[i])
      expect(streetsLine.customdata[i][1]).toBe(nonShowdown.customdata[i][1])
      const parts = streetsView.filter(l => l.uid.startsWith('end-'))
      expect(parts.reduce((s, l) => s + cents(l.y[i]), 0)).toBe(cents(streetsLine.y[i]))
    })
  })
})

describe('profit graph, by-street view, at any stake', () => {
  const players = [1, 2].map((seat): Player => ({ seat, name: `Player${seat}`, position: null, stack: 10_000, cards: null }))
  const act = (seat: number, kind: Action['kind'], amount = 0): Action => ({ seat, kind, amount, total: amount, allIn: false })
  /** A hand at 500/1,000: a third of a bb is no whole number of cents. */
  const at = (id: string, net: number, streets: Partial<Record<'preflop' | 'flop' | 'turn' | 'river', Action[]>>): HeroHand => ({
    ...entry(id, net),
    hand: testHand({ id, players, sb: 500, bb: 1_000, streets: { preflop: [], flop: [], turn: [], river: [], ...streets } }),
  })
  const limped = [act(2, 'call', 500), act(1, 'check')]
  const heroes = [
    at('blind', -333, { preflop: [act(2, 'raise', 3_000), act(1, 'fold')] }),
    at('threeBet', -333, { preflop: [act(2, 'raise', 3_000), act(1, 'raise', 9_000), act(2, 'fold')] }),
    at('flopFold', -334, { preflop: limped, flop: [act(1, 'check'), act(2, 'bet', 2_000), act(1, 'fold')] }),
    at('showdown', 700, { preflop: limped }),
    at('freeFold', 0, { preflop: [act(1, 'fold')] }),
  ]
  type Line = { uid: string; y: number[]; customdata: string[][] }
  const linesOf = (view: 'streets' | 'showdown') => buildProfitFigure(heroes, 'bb', i18n.t, view).traces.slice(1) as unknown as Line[]
  const lines = linesOf('streets')
  const line = (uid: string) => lines.find(l => l.uid === uid)!

  it('rounds the parts so that they add up to the non-showdown line to the cent, tooltips too', () => {
    // Rounded one by one: -0.33, -0.33 and -0.33 against -1.00.
    expect(line('end-blinds').y.at(-1)).toBe(-0.33)
    expect(line('end-preflop').y.at(-1)).toBe(-0.33)
    expect(line('end-flop').y.at(-1)).toBe(-0.34)
    expect(line('nonShowdown').y.at(-1)).toBe(-1)
    const parts = lines.slice(0, 5)
    line('nonShowdown').y.forEach((total, i) =>
      expect(Math.round(parts.reduce((s, l) => s + l.y[i], 0) * 100)).toBe(Math.round(total * 100))
    )
    expect(parts.map(l => l.customdata.at(-1)![1])).toEqual(['-0.33', '-0.33', '-0.34', '0.00', '0.00'])
    expect(line('nonShowdown').customdata.at(-1)![1]).toBe('-1.00')
  })

  it("draws the same non-showdown line as the showdown view", () => {
    expect(line('nonShowdown').y).toEqual(linesOf('showdown').find(l => l.uid === 'nonShowdown')!.y)
    // Even where net has a cent over: -0.334 at showdown and -0.334 not, -0.67 in all.
    const pair = [at('sd', -334, { preflop: limped }), at('fold', -334, { preflop: [act(2, 'raise', 3_000), act(1, 'fold')] })]
    const nonShowdownIn = (view: 'streets' | 'showdown') =>
      (buildProfitFigure(pair, 'bb', i18n.t, view).traces.slice(1) as unknown as Line[]).find(l => l.uid === 'nonShowdown')!
    expect(nonShowdownIn('showdown').y).toEqual([0, -0.33])
    expect(nonShowdownIn('streets').y).toEqual([0, -0.33])
    expect(nonShowdownIn('showdown').customdata.map(row => row[1])).toEqual(nonShowdownIn('streets').customdata.map(row => row[1]))
  })

  it('leaves a fold with nothing in out of the table: it costs nothing', () => {
    const [blinds] = buildProfitFigure(heroes, 'chips', i18n.t, 'streets').streets!
    expect(blinds.heroFolded).toEqual({ hands: 1, amount: -333 })
  })
})

describe('roundToSum', () => {
  it('rounds each part within a cent of itself, adding up to the sum', () => {
    expect(roundToSum([-0.333, -0.333, -0.334], -1)).toEqual([-0.33, -0.33, -0.34])
    expect(roundToSum([0.333, 0.333, 0.334], 1)).toEqual([0.33, 0.33, 0.34])
    expect(roundToSum([0.29, 1.1, 0], 1.39)).toEqual([0.29, 1.1, 0])
    expect(roundToSum([], 0)).toEqual([])
  })

  it('gives a tie for the missing cent to the first part, and handles two parts and mixed signs', () => {
    expect(roundToSum([-0.334, -0.334], -0.67)).toEqual([-0.33, -0.34])
    expect(roundToSum([0.334, 0.334], 0.67)).toEqual([0.34, 0.33])
    expect(roundToSum([1.005, 2.004, -0.009], 3)).toEqual([1.01, 2, -0.01])
  })
})

describe('chipUnit', () => {
  it.each([
    [187_654_321_000, 'en', 1e9, 'B'],
    [5_000_000, 'en', 1e6, 'M'],
    [999, 'en', 1, ''],
    [187_654_321_000, 'ko', 1e8, '억'],
    [3_000_000_000_000, 'ko', 1e12, '조'],
    [50_000, 'ko', 1e4, '만'],
    [9_000, 'ko', 1e3, '천'],
    [999, 'ko', 1, ''],
  ])('%d in %s counts in %d (%s)', (max, lang, scale, suffix) => {
    expect(chipUnit(max, lang)).toEqual({ scale, suffix })
  })
})

describe('profit graph, many hands', () => {
  it('draws far more hands than a function call can take arguments', () => {
    // 150k hands put 300k points in the rake view; spread into Math.max, that overflows the stack.
    const hand = testHand({ id: 'x' })
    const heroes = Array.from({ length: 150_000 }, (_, i): HeroHand => ({ hand, net: i % 2 ? 100 : -90, rakePaid: 2, jackpotFeePaid: 0, jackpot: 0 }))
    const fig = buildProfitFigure(heroes, 'chips', i18n.t, 'rake', null, 'en')
    expect((fig.traces.find(d => d.name === 'Net won (rebuilt)') as { y: number[] }).y).toHaveLength(150_000)
  })
})

