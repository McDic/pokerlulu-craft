/**
 * The exporter as the guide offers it: the readable script, and the bookmarklet built from it.
 *
 * Both are run against a fake Pokerlulu relay serving the synthetic fixtures, all the way to the
 * downloaded file, which must then load and convert. Nothing here touches the network: `fetch`,
 * `location` and the download are stand-ins.
 */

import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import exporterSource from '../../../collector/pokerlulu-export.js?raw'
import { href, version } from 'virtual:exporter-bookmarklet'
import { convertStore } from '../importer/convertStore'
import { loadText } from '../importer/importFiles'
import { dayPayload, ringLog } from '../test/fixtures'
import { ExporterGuide } from './ExporterGuide'

const bookmarkletCode = decodeURIComponent(href.slice('javascript:'.length))

const players = [
  { seat: 0, uid: 'villain', stack: 5_000, hand: ['7h', '7s'] },
  { seat: 1, uid: 'me', stack: 5_000, hand: ['Ac', 'Ad'] },
]
const log = (id: string) =>
  ringLog({
    id, players, button: 0, sbSeat: 0, bbSeat: 1, sb: 50, bb: 100, startBet: [50, 100],
    events: [['bet', 0, 50, 'call'], ['bet', 1, 0, 'call'], ['round', 'flop', [['2c', '5d', '9h']]], ['win', [[1, 190]]]],
  })

/** What the relay answers, by path, in the API's own `{ statusCode, data }` envelope. */
const RELAY: Record<string, unknown> = {
  '/next/api/q/user/hands/holdem/days': ['2026-12-01'],
  '/next/api/q/user/hands/holdem/day/2026-12-01': dayPayload('2026-12-01', [
    { id: 'a', hole: 'AcAd', profit: 90 },
    { id: 'b', hole: 'AcAd', profit: 90 },
  ]),
  '/next/api/q/user/hands/ring/log/a': log('a'),
  '/next/api/q/user/hands/ring/log/b': log('b'),
}

/** Runs exporter code as a page on `hostname` would, and returns what it fetched and saved. */
async function runExporter(code: string, hostname: string) {
  const requested: string[] = []
  const saved: Array<{ name: string; blob: Blob }> = []
  let pending: Blob | null = null
  vi.useFakeTimers()
  vi.stubGlobal('alert', vi.fn())
  vi.stubGlobal('fetch', vi.fn(async (path: string, init?: RequestInit) => {
    requested.push(path)
    expect((init?.headers as Record<string, string>)['x-lulu-relay']).toBe('raw')
    const found = path in RELAY
    return new Response(JSON.stringify(found ? { statusCode: 200, data: RELAY[path] } : { statusCode: 404, message: 'Not found' }), {
      status: found ? 200 : 404,
      headers: { 'content-type': 'application/json' },
    })
  }))
  vi.stubGlobal('URL', Object.assign(URL, {
    createObjectURL: (blob: Blob) => {
      pending = blob
      return 'blob:export'
    },
    revokeObjectURL: () => {},
  }))
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    saved.push({ name: this.download, blob: pending! })
  })

  // `location` is a parameter, so the code sees the host we choose. A bookmarklet's code runs as
  // a script in the page, which is what a function body is closest to.
  new Function('location', code)({ hostname })
  // Requests are spaced ~1.5 s apart; let the fake clock run until the file is saved.
  for (let i = 0; i < 60 && saved.length === 0 && hostname.endsWith('pokerlulu.com'); i++) {
    await vi.advanceTimersByTimeAsync(1_000)
  }
  click.mockRestore()
  return { requested, saved, alert: vi.mocked(alert) }
}

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  delete (window as { __pokerluluCraft?: unknown }).__pokerluluCraft
  document.body.innerHTML = ''
})

describe('exporter bookmarklet', () => {
  it('is the exporter script, minified, ending without a value', () => {
    expect(href.startsWith('javascript:')).toBe(true)
    expect(bookmarkletCode.length).toBeLessThan(exporterSource.length / 2)
    expect(bookmarkletCode.endsWith(';void 0')).toBe(true)
    expect(() => new Function(bookmarkletCode)).not.toThrow()
    expect(version).toBe(/const COLLECTOR_VERSION = '([^']+)'/.exec(exporterSource)![1])
    // The version the file records; the minifier picks its own quotes.
    expect(/collectorVersion:["'`]([^"'`]+)/.exec(bookmarkletCode)?.[1]).toBe(version)
  })

  it.each([
    ['script', exporterSource],
    ['bookmarklet', bookmarkletCode],
  ])('the %s only says where to run it, anywhere but pokerlulu.com', async (_, code) => {
    const { requested, saved, alert } = await runExporter(code, 'example.github.io')
    expect(alert).toHaveBeenCalledWith(expect.stringContaining('https://pokerlulu.com'))
    expect(requested).toEqual([])
    expect(saved).toEqual([])
  })

  it.each([
    ['script', exporterSource],
    ['bookmarklet', bookmarkletCode],
  ])('the %s exports every hand on pokerlulu.com, in a file the app loads', async (_, code) => {
    const { requested, saved, alert } = await runExporter(code, 'pokerlulu.com')
    expect(alert).not.toHaveBeenCalled()
    expect(requested).toEqual(Object.keys(RELAY))
    expect(saved).toHaveLength(1)
    expect(saved[0].name).toMatch(/^pokerlulu-ring_2026-12-01_2026-12-01_\d{8}T\d{6}\.json$/)

    const file = loadText(saved[0].name, await saved[0].blob.text())
    expect(file.files[0]).toMatchObject({ kind: 'export', hands: 2 })
    const converted = convertStore(file.store)
    expect(converted.hands.map(h => h.id)).toEqual(['a', 'b'])
    expect(converted.warnings).toEqual([])
  })
})

describe('ExporterGuide', () => {
  it('offers the bookmarklet as a link to drag, and explains instead of running when clicked', () => {
    render(<ExporterGuide open />)
    const link = screen.getByText('Pokerlulu Craft export')
    // Set on the element, past React, which would replace a javascript: URL with one that throws.
    expect(link.getAttribute('href')).toBe(href)
    expect(screen.getByText(`The bookmark holds exporter v${version}.`, { exact: false })).toBeTruthy()

    const click = new MouseEvent('click', { bubbles: true, cancelable: true })
    fireEvent(link, click)
    expect(click.defaultPrevented).toBe(true)
    expect(screen.getByRole('status').textContent).toContain('Drag this button to your bookmarks bar')
  })
})
