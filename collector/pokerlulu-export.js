/*
 * Pokerlulu Craft — Ring Game hand history exporter.
 *
 * HOW TO USE
 *   1. Log in at https://pokerlulu.com in a desktop browser.
 *   2. Open DevTools (F12) → Console. (Chrome asks you to type `allow pasting` the first time.)
 *   3. Paste this whole file and press Enter. A small panel shows progress; when it finishes,
 *      a `pokerlulu-ring_*.json` file is downloaded.
 *
 *   Or, without the console: drag the web app's "Pokerlulu Craft export" button to the bookmarks
 *   bar and click that bookmark on pokerlulu.com. The bookmark is this file, minified.
 *
 *   You can press "Stop & save" at any time: you get a file with everything so far, and running
 *   the script again later continues where it stopped. Every hand log is cached in this browser
 *   (IndexedDB for pokerlulu.com) the moment it arrives, so nothing is downloaded twice.
 *
 * WHAT IT DOES
 *   Pokerlulu has no export button. Its own "핸드 히스토리" page reads your hands through a
 *   same-origin relay (`/next/api/q/...`), authenticated by your session cookie. This script makes
 *   the same read-only requests, one at a time, and saves the responses verbatim:
 *
 *     /user/hands/holdem/days          the KST days that have ring-game hands
 *     /user/hands/holdem/day/:day      one whole day, columnar (hole, board, position, profit, EV…)
 *     /user/hands/ring/log/:id         one hand's full action log
 *
 *   Nothing is sent anywhere except pokerlulu.com itself; the file is only saved to your disk.
 *
 * PACE
 *   Pokerlulu rate-limits these requests, and while you are limited your own hand history page
 *   stops loading too. So the script goes slowly on purpose: one request every ~1.5 seconds, a long
 *   pause and half the speed whenever the server answers 429 (honouring Retry-After), and only a
 *   slow creep back up after hundreds of clean requests. A first export of ~10,000 hands takes
 *   about four to five hours; later exports only fetch hands that are not cached yet. Hands are
 *   fetched oldest first, so the ones about to expire are saved first.
 *
 * RETENTION
 *   Pokerlulu keeps ring-game hand history for 30 days only. Export at least every few weeks and
 *   keep every file: the analyzer merges any number of exports and de-duplicates hands by id.
 *
 * This uses Pokerlulu's internal endpoints, which are not a public API and may change at any time.
 */
(async () => {
  'use strict'

  // ---------------------------------------------------------------------------------------------
  // Settings — edit before pasting if you need to.
  // ---------------------------------------------------------------------------------------------
  const CONFIG = {
    /** 'YYYY-MM-DD' (KST): skip days before this one. */
    since: null,
    /** Fetch each hand's full action log (one request per hand). */
    fetchLogs: true,
    /** Starting gap between requests, in milliseconds. Adjusted automatically from there. */
    startIntervalMs: 1500,
    /** The pace never goes faster than this… */
    minIntervalMs: 1200,
    /** …or slower than this, between requests (rate-limit pauses come on top). */
    maxIntervalMs: 15000,
    /** Keep fetched hands in this browser so a later run can resume. */
    useCache: true,
    /** Forget the cache before starting (re-download everything). */
    resetCache: false,
  }

  const COLLECTOR_VERSION = '0.2.2'
  const RELAY = '/next/api/q'
  const MAX_ATTEMPTS = 5
  /** A request with no answer by then is given up and tried again, like a network error. */
  const REQUEST_TIMEOUT_MS = 30 * 1000
  /** A rate limit longer than this ends the run (saving what is done) instead of waiting it out. */
  const MAX_PAUSE_MS = 10 * 60 * 1000

  // ---------------------------------------------------------------------------------------------
  // Guards
  // ---------------------------------------------------------------------------------------------
  if (!/(^|\.)pokerlulu\.com$/.test(location.hostname)) {
    alert('Run this on https://pokerlulu.com (logged in), not on ' + location.hostname + '.')
    return
  }
  if (window.__pokerluluCraft && window.__pokerluluCraft.running) {
    alert('The Pokerlulu Craft exporter is already running in this tab.')
    return
  }
  const control = { running: true, stopRequested: false }
  window.__pokerluluCraft = control
  // Proof in the console that the script ran at all, whatever happens to the panel.
  console.info('[Pokerlulu Craft] exporter v' + COLLECTOR_VERSION + ' started')
  /** The request in flight, so "Stop & save" does not have to wait for it. */
  let inflight = null

  // ---------------------------------------------------------------------------------------------
  // Progress panel (DOM APIs + textContent only; nothing from the network is parsed as HTML)
  // ---------------------------------------------------------------------------------------------
  const panel = document.createElement('div')
  Object.assign(panel.style, {
    position: 'fixed',
    right: '16px',
    bottom: '16px',
    zIndex: '2147483647',
    width: '340px',
    padding: '12px 14px',
    background: '#1a1a1a',
    color: '#eee',
    border: '1px solid #444',
    borderRadius: '10px',
    font: '13px/1.45 system-ui, sans-serif',
    boxShadow: '0 6px 24px rgba(0,0,0,.45)',
  })
  const title = document.createElement('div')
  title.textContent = 'Pokerlulu Craft v' + COLLECTOR_VERSION + ' — exporting ring hands'
  title.style.fontWeight = '600'
  const status = document.createElement('div')
  status.style.margin = '6px 0 8px'
  status.style.whiteSpace = 'pre-line'
  const stopButton = document.createElement('button')
  stopButton.textContent = 'Stop & save'
  Object.assign(stopButton.style, {
    padding: '4px 10px',
    background: '#333',
    color: '#eee',
    border: '1px solid #666',
    borderRadius: '6px',
    cursor: 'pointer',
  })
  stopButton.onclick = () => {
    control.stopRequested = true
    stopButton.disabled = true
    stopButton.textContent = 'Stopping…'
    if (inflight) inflight.abort()
  }
  panel.append(title, status, stopButton)
  document.body.appendChild(panel)

  let statusLines = { main: '', note: '' }
  const render = () => {
    status.textContent = [statusLines.main, statusLines.note].filter(Boolean).join('\n')
  }
  const setStatus = text => {
    statusLines.main = text
    render()
  }
  const setNote = text => {
    statusLines.note = text
    render()
  }
  const finishPanel = text => {
    statusLines = { main: text, note: '' }
    render()
    stopButton.textContent = 'Close'
    stopButton.disabled = false
    stopButton.onclick = () => panel.remove()
  }

  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

  /** Sleeps in short steps so "Stop & save" takes effect during long pauses too. */
  async function interruptibleSleep(ms) {
    const until = Date.now() + ms
    while (!control.stopRequested && Date.now() < until) {
      await sleep(Math.min(500, until - Date.now()))
    }
  }

  const fmtDuration = ms => {
    const s = Math.max(0, Math.round(ms / 1000))
    const h = Math.floor(s / 3600)
    const m = Math.floor((s % 3600) / 60)
    return h > 0 ? `${h}h ${m}m` : m > 0 ? `${m}m ${s % 60}s` : `${s}s`
  }

  // ---------------------------------------------------------------------------------------------
  // Cache (IndexedDB on pokerlulu.com; falls back to memory if unavailable)
  // ---------------------------------------------------------------------------------------------
  const cache = await openCache()

  async function openCache() {
    const memory = { logs: new Map(), days: new Map() }
    const memoryCache = {
      persistent: false,
      getLog: async id => memory.logs.get(id),
      hasLogs: async ids => new Set(ids.filter(id => memory.logs.has(id))),
      putLog: async (id, value) => void memory.logs.set(id, value),
      getDay: async day => memory.days.get(day),
      putDay: async (day, value) => void memory.days.set(day, value),
      clear: async () => {
        memory.logs.clear()
        memory.days.clear()
      },
    }
    if (!CONFIG.useCache || typeof indexedDB === 'undefined') return memoryCache

    let db
    try {
      db = await new Promise((resolve, reject) => {
        const req = indexedDB.open('pokerlulu-craft-exporter', 1)
        req.onupgradeneeded = () => {
          req.result.createObjectStore('logs')
          req.result.createObjectStore('days')
        }
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(req.error)
      })
    } catch (e) {
      console.warn('[Pokerlulu Craft] IndexedDB unavailable, not caching:', e)
      return memoryCache
    }

    const run = (store, mode, fn) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(store, mode)
        const req = fn(tx.objectStore(store))
        tx.oncomplete = () => resolve(req && req.result)
        tx.onerror = () => reject(tx.error)
        tx.onabort = () => reject(tx.error)
      })

    return {
      persistent: true,
      getLog: id => run('logs', 'readonly', s => s.get(id)),
      hasLogs: async ids => {
        const keys = await run('logs', 'readonly', s => s.getAllKeys())
        const have = new Set(keys.map(String))
        return new Set(ids.filter(id => have.has(id)))
      },
      putLog: (id, value) => run('logs', 'readwrite', s => s.put(value, id)),
      getDay: day => run('days', 'readonly', s => s.get(day)),
      putDay: (day, value) => run('days', 'readwrite', s => s.put(value, day)),
      clear: async () => {
        await run('logs', 'readwrite', s => s.clear())
        await run('days', 'readwrite', s => s.clear())
      },
    }
  }

  // ---------------------------------------------------------------------------------------------
  // Polite fetching
  // ---------------------------------------------------------------------------------------------

  /**
   * One request at a time, spaced by `interval`. A 429 pauses everything and doubles the spacing;
   * only a long clean streak narrows it again, a little. Quick to back off, slow to speed up:
   * while rate-limited, the account cannot see its own hand history on the site either.
   */
  const limiter = {
    interval: CONFIG.startIntervalMs,
    lastAt: 0,
    streak: 0,
    hits: 0,
    async pace() {
      const wait = this.lastAt + this.interval - Date.now()
      if (wait > 0) await interruptibleSleep(wait)
      this.lastAt = Date.now()
    },
    success() {
      this.hits = 0
      if (++this.streak >= 200) {
        this.streak = 0
        this.interval = Math.max(CONFIG.minIntervalMs, Math.round(this.interval * 0.95))
      }
    },
    /** Returns how long to pause before trying again. */
    rateLimited(retryAfterMs) {
      this.streak = 0
      this.hits++
      this.interval = Math.min(CONFIG.maxIntervalMs, Math.round(this.interval * 2))
      // A rate-limit hit locks the hand history pages for the whole account (observed: ~30s), so
      // the first pause is comfortably longer than that, and each repeat doubles it.
      const backoff = Math.min(MAX_PAUSE_MS, 60000 * 2 ** (this.hits - 1))
      return retryAfterMs !== null ? Math.max(retryAfterMs, 1000) : backoff
    },
  }

  class FetchError extends Error {
    constructor(path, status, message, errorCode) {
      super(message)
      this.path = path
      this.status = status
      this.errorCode = errorCode
    }
  }

  /** `Retry-After` (seconds or HTTP date) or a `blockedUntil` timestamp in the body, as ms. */
  function retryAfter(res, body) {
    const header = res.headers.get('retry-after')
    if (header) {
      const secs = Number(header)
      if (Number.isFinite(secs)) return secs * 1000
      const at = Date.parse(header)
      if (Number.isFinite(at)) return at - Date.now()
    }
    if (body && typeof body === 'object' && typeof body.blockedUntil === 'string') {
      const at = Date.parse(body.blockedUntil)
      if (Number.isFinite(at)) return at - Date.now()
    }
    return null
  }

  const retryable = status => status === 0 || status >= 500

  /**
   * GET one relay path and return its `data`.
   *
   * Rate-limit answers are waited out and do not use up an attempt; network errors and 5xx get
   * MAX_ATTEMPTS tries with backoff; anything else fails at once.
   */
  async function getData(path) {
    let lastError = null
    let attempt = 0
    while (attempt < MAX_ATTEMPTS) {
      if (control.stopRequested) throw new FetchError(path, null, 'Stopped')
      await limiter.pace()
      if (control.stopRequested) throw new FetchError(path, null, 'Stopped')

      // Timed out (or stopped) by aborting: the body read below is covered too.
      const request = new AbortController()
      inflight = request
      const timer = setTimeout(() => request.abort(), REQUEST_TIMEOUT_MS)
      const timedOut = () => request.signal.aborted && !control.stopRequested
      let res
      try {
        res = await fetch(RELAY + path, {
          credentials: 'same-origin',
          cache: 'no-store',
          // Ask the relay to pass the API's response through untouched, exactly as Pokerlulu's
          // own pages do. The relay's other mode returns bodies that do not parse for day payloads.
          headers: { Accept: 'application/json', 'x-lulu-relay': 'raw' },
          signal: request.signal,
        })
      } catch (e) {
        clearTimeout(timer)
        const message = timedOut()
          ? 'No answer within ' + REQUEST_TIMEOUT_MS / 1000 + ' s'
          : String(e && e.message ? e.message : e)
        lastError = new FetchError(path, 0, message)
        attempt++
        await interruptibleSleep(Math.min(30000, 1000 * 2 ** attempt))
        continue
      }

      const type = res.headers.get('content-type') || ''
      let text = ''
      let body = null
      let parsed = false
      if (type.includes('json')) {
        try {
          text = await res.text()
          body = JSON.parse(text)
          parsed = true
        } catch (e) {
          parsed = false
        }
      }
      clearTimeout(timer)
      inflight = null

      // Rate limited: either on the status line or inside the API envelope.
      const envelopeStatus =
        parsed && body && typeof body === 'object'
          ? typeof body.statusCode === 'number'
            ? body.statusCode
            : body.ok === false && body.error && typeof body.error.status === 'number'
              ? body.error.status
              : null
          : null
      if (res.status === 429 || envelopeStatus === 429) {
        const pause = limiter.rateLimited(retryAfter(res, parsed ? body : null))
        if (pause > MAX_PAUSE_MS) {
          throw new FetchError(
            path,
            429,
            'Rate limited until ' + new Date(Date.now() + pause).toLocaleTimeString() + '. Run again after that.',
            'RateLimited'
          )
        }
        setNote(
          `Rate limited by Pokerlulu — pausing ${fmtDuration(pause)}, ` +
            `then ~${(1000 / limiter.interval).toFixed(1)} req/s.`
        )
        await interruptibleSleep(pause)
        setNote('')
        continue
      }

      if (!type.includes('json')) {
        lastError = new FetchError(
          path,
          res.status,
          'Expected JSON but got ' + (type || 'nothing') + ' — are you logged in?'
        )
        if (retryable(res.status)) {
          attempt++
          await interruptibleSleep(Math.min(30000, 1000 * 2 ** attempt))
          continue
        }
        // A page instead of data, without a server error: the login wall.
        lastError.loginWall = true
        throw lastError
      }

      if (!parsed) {
        // Keep the start of whatever came back: it is the only clue to what the server sent.
        const preview = text.slice(0, 120).replace(/\s+/g, ' ')
        lastError = new FetchError(
          path,
          res.status,
          `Malformed JSON (${text.length} chars, ${res.headers.get('content-encoding') || 'no encoding'}): ${preview}`
        )
        attempt++
        await interruptibleSleep(Math.min(30000, 1000 * 2 ** attempt))
        continue
      }

      let error = null
      let data
      if (body && typeof body === 'object' && typeof body.ok === 'boolean') {
        // Relay envelope: `{ ok, data }` or `{ ok: false, error: { status, message, errorCode } }`.
        if (body.ok) data = body.data
        else {
          const err = body.error || {}
          error = new FetchError(
            path,
            typeof err.status === 'number' ? err.status : res.status,
            err.message || 'Request failed',
            err.errorCode
          )
        }
      } else if (body && typeof body === 'object' && typeof body.statusCode === 'number') {
        // The API's own envelope: `{ statusCode, data }` or `{ statusCode >= 400, message, errorCode }`.
        if (body.statusCode < 400) data = body.data === undefined ? null : body.data
        else {
          error = new FetchError(
            path,
            body.statusCode,
            typeof body.message === 'string' ? body.message : 'Request failed',
            typeof body.errorCode === 'string' ? body.errorCode : undefined
          )
        }
      } else if (!res.ok) {
        error = new FetchError(path, res.status, 'HTTP ' + res.status)
      } else {
        data = body // not an envelope; keep whatever came back
      }

      if (error) {
        lastError = error
        if (retryable(error.status)) {
          attempt++
          await interruptibleSleep(Math.min(30000, 1000 * 2 ** attempt))
          continue
        }
        throw error
      }
      limiter.success()
      return data
    }
    throw lastError
  }

  const isAuthError = e =>
    e instanceof FetchError && (e.status === 401 || e.status === 403 || e.loginWall === true)
  const isFatal = e => isAuthError(e) || (e instanceof FetchError && e.errorCode === 'RateLimited')

  // ---------------------------------------------------------------------------------------------
  // Helpers for Pokerlulu's payloads
  // ---------------------------------------------------------------------------------------------

  /**
   * The columnar hand table inside a day payload (`{ ids: [...], ... }`), looked for a couple of
   * levels down in case it arrives wrapped in one more envelope.
   */
  function handColumns(payload, depth = 0) {
    if (!payload || typeof payload !== 'object' || depth > 3) return null
    if (Array.isArray(payload.ids)) return payload
    for (const key of ['data', 'result', 'hands', 'summary']) {
      const found = handColumns(payload[key], depth + 1)
      if (found) return found
    }
    return null
  }

  /** Top-level keys of a payload, for the console when it does not look as expected. */
  const shapeOf = v =>
    Array.isArray(v) ? `array(${v.length})` : v && typeof v === 'object' ? `{${Object.keys(v).join(', ')}}` : typeof v

  /** `days` may be a list of 'YYYY-MM-DD' strings or of objects carrying one. */
  function dayKey(entry) {
    if (typeof entry === 'string') return entry
    if (entry && typeof entry === 'object') {
      for (const k of ['day', 'date', 'key']) if (typeof entry[k] === 'string') return entry[k]
    }
    return null
  }

  /** When a KST day is over, as epoch ms: midnight KST of the next day is 15:00 UTC of this one. */
  const dayEndsAt = day => Date.parse(day + 'T15:00:00Z')

  // ---------------------------------------------------------------------------------------------
  // Collection
  // ---------------------------------------------------------------------------------------------
  const startedAt = new Date()
  const days = [] // [{ day, data }]
  const failures = [] // [{ path, status, message, errorCode }]
  let complete = false
  let abortReason = null
  let dayList = []
  let handIds = []
  let fetchedLogs = 0

  const recordFailure = e =>
    failures.push({
      path: e.path || null,
      status: e.status === undefined ? null : e.status,
      message: e.message,
      errorCode: e.errorCode === undefined ? null : e.errorCode,
    })

  try {
    if (CONFIG.resetCache) await cache.clear()

    setStatus('Listing days…')
    const daysPayload = await getData('/user/hands/holdem/days')
    const rawDays = Array.isArray(daysPayload)
      ? daysPayload
      : daysPayload && Array.isArray(daysPayload.days)
        ? daysPayload.days
        : []
    dayList = [...new Set(rawDays.map(dayKey).filter(Boolean))]
      .filter(d => !CONFIG.since || d >= CONFIG.since)
      .sort()

    // 1) Day summaries. A day fetched after it ended cannot change, so its cached copy is reused.
    const ids = []
    for (let i = 0; i < dayList.length && !control.stopRequested; i++) {
      const day = dayList[i]
      setStatus(
        `Day ${i + 1}/${dayList.length}: ${day}\nHands so far: ${ids.length}` +
          (failures.length ? `\nFailures: ${failures.length} (see console)` : '')
      )
      try {
        const cached = await cache.getDay(day)
        let data
        if (cached && cached.fetchedAt > dayEndsAt(day)) {
          data = cached.data
        } else {
          data = await getData('/user/hands/holdem/day/' + encodeURIComponent(day))
          await cache.putDay(day, { fetchedAt: Date.now(), data })
        }
        days.push({ day, data })
        const columns = handColumns(data)
        if (columns) for (const id of columns.ids) ids.push(String(id))
        else console.warn('[Pokerlulu Craft] no hand list in day', day, '- payload shape:', shapeOf(data))
      } catch (e) {
        if (isFatal(e)) throw e
        if (e.status !== null) {
          console.warn('[Pokerlulu Craft] day', day, 'failed:', e.status, e.message, e.errorCode || '')
          recordFailure(e)
        }
      }
    }
    handIds = [...new Set(ids)]

    // 2) Per-hand action logs, skipping those already cached by an earlier run.
    if (CONFIG.fetchLogs && !control.stopRequested) {
      const have = await cache.hasLogs(handIds)
      const todo = handIds.filter(id => !have.has(id))
      const runStart = Date.now()
      for (let i = 0; i < todo.length && !control.stopRequested; i++) {
        const id = todo[i]
        const left = todo.length - i
        const perHand = i > 0 ? (Date.now() - runStart) / i : limiter.interval
        setStatus(
          `Days: ${days.length}/${dayList.length}\n` +
            `Hand logs: ${have.size + fetchedLogs}/${handIds.length}` +
            (have.size ? ` (${have.size} from cache)` : '') +
            `\nPace: ~${(1000 / limiter.interval).toFixed(1)} req/s · ~${fmtDuration(left * perHand)} left` +
            (failures.length ? `\nFailures: ${failures.length} (see console)` : '')
        )
        try {
          const data = await getData('/user/hands/ring/log/' + encodeURIComponent(id))
          await cache.putLog(id, data)
          fetchedLogs++
        } catch (e) {
          if (isFatal(e)) throw e
          if (e.status !== null) {
            console.warn('[Pokerlulu Craft] hand', id, 'failed:', e.status, e.message, e.errorCode || '')
            recordFailure(e)
          }
        }
      }
    }

    complete = !control.stopRequested
  } catch (e) {
    abortReason = e
    if (e && e.path) recordFailure(e)
    else failures.push({ path: null, status: null, message: String(e), errorCode: null })
  }

  // ---------------------------------------------------------------------------------------------
  // Save
  // ---------------------------------------------------------------------------------------------
  control.running = false

  // Nothing to save: say why, and never download an empty file.
  if (days.length === 0) {
    const why = isAuthError(abortReason)
      ? 'You do not seem to be logged in to pokerlulu.com (' + abortReason.message + '). ' +
        'Log in, then run the exporter again.'
      : abortReason
        ? 'Nothing was saved: ' + abortReason.message + '.'
        : dayList.length === 0
          ? 'Pokerlulu lists no ring-game hands for this account. It keeps them for 30 days; ' +
            'if you have played ring games since then, check that you are logged in.'
          : 'Nothing was saved: no day could be downloaded (see the console).'
    finishPanel(why)
    console.warn('[Pokerlulu Craft]', why, failures)
    // The page's own pop-ups (a login dialog, say) can cover the panel; an alert they cannot.
    if (!control.stopRequested) alert('Pokerlulu Craft: ' + why)
    return
  }

  setStatus('Preparing the file…')
  const logs = {}
  if (CONFIG.fetchLogs) {
    for (const id of handIds) {
      const log = await cache.getLog(id)
      if (log !== undefined) logs[id] = log
    }
  }
  const logCount = Object.keys(logs).length

  const exported = {
    format: 'pokerlulu-craft',
    kind: 'ring',
    version: 1,
    collectorVersion: COLLECTOR_VERSION,
    exportedAt: new Date().toISOString(),
    startedAt: startedAt.toISOString(),
    complete,
    config: { since: CONFIG.since, fetchLogs: CONFIG.fetchLogs },
    days,
    logs,
    failures,
  }

  const first = days.length ? days[0].day : 'none'
  const last = days.length ? days[days.length - 1].day : 'none'
  const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)
  const filename = `pokerlulu-ring_${first}_${last}_${stamp}${exported.complete ? '' : '_partial'}.json`
  const blob = new Blob([JSON.stringify(exported)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60000)

  const resumeHint =
    !exported.complete && cache.persistent ? '\nRun the script again later to continue.' : ''
  const summary =
    `${exported.complete ? 'Done' : abortReason ? 'Stopped: ' + abortReason.message : 'Stopped'}\n` +
    `Saved ${filename}\n` +
    `Days: ${days.length}, hands: ${handIds.length}` +
    (CONFIG.fetchLogs ? `, logs: ${logCount} (${fetchedLogs} new)` : '') +
    (failures.length ? `\nFailures: ${failures.length} (see console)` : '') +
    resumeHint
  finishPanel(summary)
  console.log('[Pokerlulu Craft]', summary)
  if (failures.length) console.table(failures)
})()
