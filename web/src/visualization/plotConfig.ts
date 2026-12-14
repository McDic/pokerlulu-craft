/**
 * The one Plotly `config` every chart is drawn with — in the app, in the static
 * export charts, and in the export's live situation runtime.
 */

import type { Config, Legend } from 'plotly.js'

export const PLOT_CONFIG: Readonly<Partial<Config>> = Object.freeze({
  responsive: true,
  // Plotly 4 turned the "Upload to Cloud" modebar button on by default. It posts the
  // chart's data to cloud.plotly.com, and this app's whole promise is that hand
  // histories never leave the browser — so it stays off everywhere.
  showSendToCloud: false,
})

/**
 * A legend in one row (wrapping as needed) under the chart. Not above it: there it shares the top
 * edge with the modebar, which catches taps even while it is faded out, so on a phone the legend's
 * first entries could not be toggled. Measured from the whole figure, so it clears the x axis
 * title, and the bottom margin grows to fit it.
 */
export const LEGEND_BELOW: Readonly<Partial<Legend>> = Object.freeze({
  orientation: 'h',
  x: 0,
  xanchor: 'left',
  yref: 'container',
  y: 0,
  yanchor: 'bottom',
})
