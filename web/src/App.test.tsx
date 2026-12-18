/**
 * The whole path a user takes: drop Pokerlulu's zip, see the numbers.
 *
 * Plotly is stubbed (it needs a real layout engine); the stub records what it was handed, so the
 * test still checks the figure the app built.
 */

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import JSZip from 'jszip'
import { describe, expect, it, vi } from 'vitest'
import App from './App'
import { ENTRY_POST, JACKPOT, SHOWDOWN, TWO_MAX, sessionFile } from './test/sampleHands'

const plotted: Array<{ data: Array<{ name?: string; y?: number[]; type?: string }> }> = []
vi.mock('./components/plot', () => ({
  default: (props: { data: Array<{ name?: string; y?: number[] }> }) => {
    plotted.push(props)
    return <div data-testid="plot" />
  },
}))

async function downloadZip(): Promise<File> {
  const zip = new JSZip()
  zip.file('홀덤 1_261201_2100.txt', sessionFile(SHOWDOWN, ENTRY_POST))
  zip.file('홀덤 6_261201_2102.txt', sessionFile(TWO_MAX))
  zip.file('홀덤 2_261217_2200.txt', sessionFile(JACKPOT))
  const bytes = await zip.generateAsync({ type: 'uint8array' })
  return new File([bytes as Uint8Array<ArrayBuffer>], 'PokerLulu_핸드히스토리_261201-261217.zip', { type: 'application/zip' })
}

async function load(file: File) {
  const input = document.getElementById('file-input') as HTMLInputElement
  await act(async () => {
    fireEvent.change(input, { target: { files: [file] } })
  })
}

describe('App', () => {
  it("shows the numbers once Pokerlulu's zip is dropped in", async () => {
    render(<App />)
    expect(screen.getByText(/Keep every zip you download/)).toBeTruthy()

    await load(await downloadZip())
    await waitFor(() => expect(screen.getByText('Headline numbers')).toBeTruthy())
    // +1,681 at showdown, +200 with the raise, +606 in the jackpot hand: 24.87 bb over 3 hands.
    expect(screen.getByText('+2,487')).toBeTruthy()
    expect(screen.getByText('+829.00')).toBeTruthy()
    // Rake from the two raked pots the hero won; the jackpot on its own card, not in net.
    expect(screen.getByText('94')).toBeTruthy()
    expect(screen.getByText('jackpots: 1 · 500.00 bb · not in net or bb/100')).toBeTruthy()

    expect(screen.getByText('Hands dealt to you, by name: 룰루짱 (3).')).toBeTruthy()
    expect(screen.getByText(/^Hands left out from 2-max tables: 1\./)).toBeTruthy()
    expect(screen.getByText('Every hand was read and passed the consistency checks.')).toBeTruthy()

    await waitFor(() => expect(screen.getAllByTestId('plot').length).toBeGreaterThan(0))
    const traces = [...plotted].reverse().find(p => p.data.some(d => d.name === 'Net won (rebuilt)'))!.data
    expect(traces.find(d => d.name === 'Net won (rebuilt)')!.y).toEqual([16.81, 18.81, 24.87])
    expect(traces.find(d => d.name === 'Before rake (rebuilt)')!.y).toEqual([17.5, 19.5, 25.81])

    await waitFor(() => expect(screen.getByText('Preflop')).toBeTruthy())
    expect(plotted.some(p => p.data.some(d => d.type === 'heatmap'))).toBe(true)
    await waitFor(() => expect(screen.getByText('Postflop')).toBeTruthy())
    expect(screen.getByRole('rowheader', { name: 'All flops' })).toBeTruthy()
  })

  it('counts a zip dropped twice once', async () => {
    render(<App />)
    await load(await downloadZip())
    await waitFor(() => expect(screen.getByText('last load: 3 new hands, 0 already loaded')).toBeTruthy())
    await load(await downloadZip())
    await waitFor(() => expect(screen.getByText('last load: 0 new hands, 3 already loaded')).toBeTruthy())
    expect(screen.getByText('+2,487')).toBeTruthy()

    fireEvent.click(screen.getByText('Clear'))
    expect(screen.queryByText('Headline numbers')).toBeNull()
  })

  it('lists a zip dropped twice, and its warnings, once', async () => {
    const zip = new JSZip()
    zip.file('홀덤 1_261201_2100.txt', sessionFile(SHOWDOWN))
    zip.file('old.txt', new Uint8Array([0xc8, 0xa6, 0xb4, 0xfd]))
    const bytes = await zip.generateAsync({ type: 'uint8array' })
    const file = () => new File([bytes as Uint8Array<ArrayBuffer>], 'PokerLulu.zip', { type: 'application/zip' })
    render(<App />)
    await load(file())
    await waitFor(() => expect(screen.getByText('warnings: 1')).toBeTruthy())
    await load(file())
    await waitFor(() => expect(screen.getByText('last load: 0 new hands, 1 already loaded')).toBeTruthy())
    expect(screen.getByText('warnings: 1')).toBeTruthy()
    expect(screen.getAllByText('PokerLulu.zip')).toHaveLength(1)
  })

  it('lists a hand of another game once, as a warning naming the game', async () => {
    const zip = new JSZip()
    zip.file('홀덤 1_261201_2100.txt', sessionFile(SHOWDOWN, ENTRY_POST.replace("Hold'em No Limit", 'Omaha Pot Limit')))
    const bytes = await zip.generateAsync({ type: 'uint8array' })
    render(<App />)
    await load(new File([bytes as Uint8Array<ArrayBuffer>], 'PokerLulu.zip', { type: 'application/zip' }))
    await waitFor(() => expect(screen.getByText("Game other than no-limit hold'em (left out)")).toBeTruthy())
    expect(screen.getByText('홀덤 1_261201_2100.txt · #1000000000000000002 · Omaha Pot Limit')).toBeTruthy()
    expect(screen.queryByText(/^Hands left out/)).toBeNull()
  })

  it('leaves a hand whose text does not add up out of every number, and says so', async () => {
    const zip = new JSZip()
    zip.file('홀덤 1_261201_2100.txt', sessionFile(SHOWDOWN.replace('Total pot 3,450', 'Total pot 3,500'), ENTRY_POST))
    const bytes = await zip.generateAsync({ type: 'uint8array' })
    render(<App />)
    await load(new File([bytes as Uint8Array<ArrayBuffer>], 'PokerLulu.zip', { type: 'application/zip' }))
    await waitFor(() => expect(screen.getByText('Headline numbers')).toBeTruthy())
    expect(screen.getByText(/^Hands left out for safety: 1\./)).toBeTruthy()
    expect(screen.getByText('left out for safety: 1 (see the import report)')).toBeTruthy()
    expect(screen.getByText('Chips put in do not add up to the stated pot')).toBeTruthy()
    // Only the hand that adds up: +200 with the raise.
    expect(screen.getByText('+200')).toBeTruthy()
    expect(screen.getByText('last load: 1 new hands, 0 already loaded')).toBeTruthy()
  })

  it('counts a hand whose first line could not be read among those left out', async () => {
    const zip = new JSZip()
    zip.file('홀덤 1_261201_2100.txt', sessionFile(SHOWDOWN.replace(' KST', ''), ENTRY_POST))
    const bytes = await zip.generateAsync({ type: 'uint8array' })
    render(<App />)
    await load(new File([bytes as Uint8Array<ArrayBuffer>], 'PokerLulu.zip', { type: 'application/zip' }))
    await waitFor(() => expect(screen.getByText('Headline numbers')).toBeTruthy())
    expect(screen.getByText(/^Hands left out for safety: 1\./)).toBeTruthy()
    expect(screen.getByText('left out for safety: 1 (see the import report)')).toBeTruthy()
  })
})
