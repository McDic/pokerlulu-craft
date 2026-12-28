/**
 * One equity worker: loads the WebAssembly module and the heads-up preflop table, then answers
 * spots one at a time. Several run side by side (see `pool.ts`); a multiway preflop spot keeps one
 * busy for about 50 ms, and a file can hold many, so they must not block the page.
 */

import type { EquityEngine, EquitySpot } from './engine'
import { createEngine } from './engine'

export type ToWorker = { type: 'init'; tableUrl: string } | { type: 'job'; index: number; spot: EquitySpot }

export type FromWorker =
  | { type: 'ready' }
  | { type: 'done'; index: number; shares: number[][] }
  | { type: 'error'; index: number | null; message: string }

/** The worker's global scope, typed by hand: the app is compiled with the DOM library only. */
const scope = self as unknown as {
  onmessage: ((event: MessageEvent<ToWorker>) => void) | null
  postMessage(message: FromWorker): void
}

let engine: EquityEngine | null = null

async function loadTable(url: string): Promise<Uint8Array | null> {
  try {
    const response = await fetch(url)
    return response.ok ? new Uint8Array(await response.arrayBuffer()) : null
  } catch {
    // Without the table, heads-up preflop spots are enumerated instead: slower, same answer.
    return null
  }
}

scope.onmessage = async (event: MessageEvent<ToWorker>) => {
  const message = event.data
  const reply = (m: FromWorker) => scope.postMessage(m)
  if (message.type === 'init') {
    try {
      engine = await createEngine(undefined, await loadTable(message.tableUrl))
      reply({ type: 'ready' })
    } catch (e) {
      reply({ type: 'error', index: null, message: String(e) })
    }
    return
  }
  try {
    if (!engine) throw new Error('worker used before init')
    reply({ type: 'done', index: message.index, shares: engine.shares(message.spot) })
  } catch (e) {
    reply({ type: 'error', index: message.index, message: String(e) })
  }
}
