/**
 * The whole path a user takes: drop an export, see the numbers, save an archive.
 *
 * Plotly is stubbed (it needs a real layout engine); the stub records what it was handed, so the
 * test still checks the figure the app built.
 */

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import App from './App'
import { convertStore } from './importer/convertStore'
import { loadBytes } from './importer/importFiles'
import { dayPayload, ringLog } from './test/fixtures'

const plotted: Array<{ data: Array<{ name?: string; y?: number[] }> }> = []
vi.mock('./components/plot', () => ({
  default: (props: { data: Array<{ name?: string; y?: number[] }> }) => {
    plotted.push(props)
    return <div data-testid="plot" />
  },
}))

const players = [
  { seat: 0, uid: 'villain', stack: 5_000, hand: ['7h', '7s'] },
  { seat: 1, uid: 'me', stack: 5_000, hand: ['Ac', 'Ad'] },
]

function exportJson(): string {
  const log = (id: string, winner: number) =>
    ringLog({
      id, players, button: 0, sbSeat: 0, bbSeat: 1, sb: 50, bb: 100, startBet: [50, 100],
      events: [
        ['bet', 0, 50, 'call'],
        ['bet', 1, 0, 'call'],
        ['round', 'flop', [['2c', '5d', '9h']]],
        ['win', [[winner, 190]]],
      ],
    })
  return JSON.stringify({
    format: 'pokerlulu-craft', kind: 'ring', version: 1, complete: true,
    days: [{ day: '2026-12-01', data: dayPayload('2026-12-01', [
      { id: 'a', hole: 'AcAd', profit: 100 },
      { id: 'b', hole: 'AcAd', profit: 90 },
      // Listed by Pokerlulu but its log not downloaded yet: reference line only.
      { id: 'c', hole: 'KcKd', profit: 500 },
    ]) }],
    logs: { a: log('a', 1), b: log('b', 1) },
    failures: [],
  })
}

async function load(text: string) {
  const input = document.getElementById('file-input') as HTMLInputElement
  const file = new File([text], 'pokerlulu-ring_test.json', { type: 'application/json' })
  await act(async () => {
    fireEvent.change(input, { target: { files: [file] } })
  })
}

describe('App', () => {
  it('shows the exporter guide first, then results after a file is loaded', async () => {
    render(<App />)
    expect(screen.getByText('Copy exporter script')).toBeTruthy()

    const input = document.getElementById('file-input') as HTMLInputElement
    const file = new File([exportJson()], 'pokerlulu-ring_test.json', { type: 'application/json' })
    await act(async () => {
      fireEvent.change(input, { target: { files: [file] } })
    })

    await waitFor(() => expect(screen.getByText('Headline numbers')).toBeTruthy())
    // Two rebuilt hands, each won for 90 after 10 rake: +180 chips, +1.8 bb, 90 bb/100.
    expect(screen.getByText('+180')).toBeTruthy()
    expect(screen.getByText('+90.00')).toBeTruthy()
    expect(screen.getByText('of 3 hands known (66.7%)')).toBeTruthy()
    // Pokerlulu: 100 + 90 + 500 over all three; 100 + 90 over the two rebuilt ones.
    expect(screen.getByText('+690')).toBeTruthy()
    expect(screen.getByText('+190')).toBeTruthy()

    await waitFor(() => expect(screen.getAllByTestId('plot').length).toBeGreaterThan(0))
    // The last profit graph drawn (the breakdown chart is drawn too).
    const traces = [...plotted].reverse().find(p => p.data.some(d => d.name === 'Net won (rebuilt)'))!.data
    const net = traces.find(d => d.name === 'Net won (rebuilt)')!
    const reference = traces.find(d => d.name === 'Pokerlulu-reported')!
    expect(net.y).toEqual([0.9, 1.8])
    expect(reference.y).toEqual([1, 1.9, 6.9])

    // Preflop: both hands in the big blind, checked behind a limp, so not voluntary.
    await waitFor(() => expect(screen.getByText('Preflop')).toBeTruthy())
    const bb = screen.getAllByRole('rowheader').find(th => th.textContent === 'BB' && th.closest('.preflop-table'))!
    const cells = [...bb.parentElement!.querySelectorAll('td')].map(td => td.textContent)
    expect(cells.slice(0, 3)).toEqual(['2', '0.0%', '0.0%'])
    const heatmap = [...plotted].reverse().find(p => p.data.some(d => (d as { type?: string }).type === 'heatmap'))
    expect(heatmap).toBeTruthy()
  })

  it('counts a file loaded twice once, and saves an archive that loads back the same', async () => {
    const saved: Array<{ blob: Blob; name: string }> = []
    let pending: Blob | null = null
    vi.stubGlobal('URL', Object.assign(URL, {
      createObjectURL: (blob: Blob) => {
        pending = blob
        return 'blob:archive'
      },
      revokeObjectURL: () => {},
    }))
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      saved.push({ blob: pending!, name: this.download })
    })

    render(<App />)
    await load(exportJson())
    await waitFor(() => expect(screen.getByText('last load: 3 new hands, 2 new hand logs')).toBeTruthy())
    await load(exportJson())
    await waitFor(() => expect(screen.getByText('last load: 0 new hands, 0 new hand logs')).toBeTruthy())
    expect(screen.getByText('+180')).toBeTruthy()

    fireEvent.click(screen.getByText('Save archive'))
    await waitFor(() => expect(saved).toHaveLength(1))
    expect(saved[0].name).toBe('pokerlulu-craft-archive_2026-12-01_2026-12-01.json.gz')
    const reloaded = await loadBytes(saved[0].name, new Uint8Array(await saved[0].blob.arrayBuffer()))
    expect(reloaded.files[0]).toMatchObject({ kind: 'archive', hands: 2, reported: 3 })
    expect(convertStore(reloaded.store).hands.map(h => h.id)).toEqual(['a', 'b'])

    click.mockRestore()
    vi.unstubAllGlobals()
  })
})
