/**
 * Chart colors. Each one names a thing and means that thing in every chart, so a reader who
 * learns "green is my result after rake" can rely on it everywhere.
 *
 * Checked with the data-viz palette validator against the panel surface `#1b1b1b` (the app is
 * dark only), for every combination that shares a chart: all inside the dark lightness band,
 * at least 3:1 against the surface, and distinguishable with full colour vision and under
 * colour-vision deficiency, pair by pair:
 *
 *   net · showdown · nonShowdown      profit graph, showdown view
 *   net                               profit graph, rake view (beforeRake is the gray context)
 *   net · rake                        breakdown bars
 *   net · allInEv                     profit graph, all-in EV view
 *   nonShowdown · STREET_ENDS         profit graph, by-street view (red against every step)
 *
 * `allInEv` sits in the colour-vision-deficiency warning band against `net` (legal only with a
 * second cue), so its line is also dotted where `net` is solid.
 *
 * `rake` and `nonShowdown` never share a chart; they are too close to do so.
 *
 * `OUTCOME` (below) is checked as its own chart's set.
 */

export const SERIES = {
  /** The hero's result after rake: the number this tool stands behind. */
  net: '#008300',
  /** The same result with the hero's rake given back. Context, so gray. */
  beforeRake: '#a3a29b',
  /** Results of hands the hero took to showdown. */
  showdown: '#3987e5',
  /** Results of hands that ended without a showdown for the hero. */
  nonShowdown: '#e66767',
  /** Rake paid. */
  rake: '#d55181',
  /** The result with every all-in replaced by its expected value. */
  allInEv: '#c98500',
} as const

/**
 * The parts of the non-showdown line, in the order a hand reaches them: blinds, preflop, flop,
 * turn, river. Streets are stages, not names, so they take one hue stepped dark to light (an
 * ordinal ramp, validated as such on the panel surface: monotone lightness, a visible step
 * between neighbours, the dark end at 2.2:1). Violet, because no other series uses it: the
 * blue, green, gold and pink hues already mean showdown, net, EV and rake. Blinds, a fixed cost
 * rather than a decision, take the darkest step and recede.
 */
export const STREET_ENDS = ['#5c34bd', '#7655df', '#9278fd', '#afa2fe', '#cfcafd'] as const

/**
 * How an all-in ended, in the all-in equity chart: two poles and a dark yellow between them. Won
 * wears the net green, since it is money coming your way; lost is red. Most equity bands hold no
 * split at all, so won and lost touch directly and were checked as a pair: CVD ΔE 8.1 (protan),
 * normal-vision ΔE 33, both above 3:1 on the surface.
 *
 * No yellow clears CVD ΔE 8 against both (to a deuteranope a yellow falls between this green and
 * this red); this one is the best found in the dark band, ΔE 6.4 against lost (deutan),
 * normal-vision ΔE 18.1 or more to either. That floor is legal with a second cue, and split has
 * two: it always sits between the other two in its stack, and every segment is parted from the
 * next by a 2px surface gap. These never share a chart with the profit graph's lines.
 */
export const OUTCOME = {
  won: SERIES.net,
  split: '#ba9807',
  lost: '#eb6263',
} as const

export const CHROME = {
  /**
   * The panel the charts sit on. Also the profit graph's plot area (Plotly backs its hover guide
   * with this colour, white if transparent) and its tooltip, which covers several lines.
   */
  surface: '#1b1b1b',
  text: '#c3c2b7',
  grid: '#2c2c2a',
  zero: '#555',
  /** Error bars: ink, not a series color. */
  interval: '#c3c2b7',
  /**
   * A reference line drawn across filled marks (the all-in chart's diagonal): dark, so it reads
   * against every bar colour it crosses rather than against the surface.
   */
  reference: '#333333',
} as const

/**
 * One hue, dark to light, for a magnitude from 0 to 1 (the starting-hand grid's frequencies):
 * the reference blue ramp, steps 600 → 100, validated as an ordinal ramp on the dark surface.
 * "Never" is the dark end, but it still clears the surface (2.1:1), so a hand that was dealt and
 * never played stays visibly apart from a hand never dealt, which gets no colour at all.
 */
export const SEQUENTIAL: readonly [number, string][] = [
  [0, '#184f95'],
  [0.25, '#256abf'],
  [0.5, '#3987e5'],
  [0.75, '#86b6ef'],
  [1, '#cde2fb'],
]
