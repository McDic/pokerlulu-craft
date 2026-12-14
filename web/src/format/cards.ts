/**
 * Card encodings.
 *
 * Pokerlulu writes cards two ways. The day summary uses strings like `"AsKd"` (rank + suit letter,
 * concatenated). The action log uses objects `{ numId, shapeId }` where `numId` counts from the ace
 * (0 = A, 1 = 2, …, 9 = T, 12 = K) and `shapeId` is ♠♥♦♣ in that order. Both become this format's
 * `"As"` strings.
 */

import type { Card } from './handHistory'

export const RANKS = '23456789TJQKA'
export const SUITS = 'shdc'

/** Pokerlulu's `numId` order: ace first. */
const LOG_RANKS = 'A23456789TJQK'

/** Normalizes one card string (`"as"`, `"AS"`, `"10s"`) to `"As"`, or null if it is not a card. */
export function normalizeCard(text: string): Card | null {
  const t = text.trim()
  const m = /^(10|[2-9tjqka])([shdc])$/i.exec(t)
  if (!m) return null
  const rank = m[1] === '10' ? 'T' : m[1].toUpperCase()
  return rank + m[2].toLowerCase()
}

/** Splits a concatenated card string (`"AsKd"`) into cards. Unreadable input yields null. */
export function parseCardString(text: string): Card[] | null {
  const t = text.replace(/[\s,|]/g, '')
  if (t.length % 2 !== 0) return null
  const cards: Card[] = []
  for (let i = 0; i < t.length; i += 2) {
    const card = normalizeCard(t.slice(i, i + 2))
    if (!card) return null
    cards.push(card)
  }
  return cards
}

/** One card from the action log, in any of the shapes it has been seen in. */
export function cardFromLog(raw: unknown): Card | null {
  if (typeof raw === 'string') return normalizeCard(raw)
  if (raw === null || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  if (typeof r.numId === 'number' && typeof r.shapeId === 'number') {
    const rank = LOG_RANKS[r.numId]
    const suit = SUITS[r.shapeId]
    return rank && suit ? rank + suit : null
  }
  if (typeof r.rank === 'string' && typeof r.suit === 'string') {
    const suit = { '♠': 's', '♥': 'h', '♦': 'd', '♣': 'c' }[r.suit] ?? r.suit
    return normalizeCard(r.rank + suit)
  }
  return null
}

/** A list of log cards; null if any entry is unreadable (so a bad card is never silently dropped). */
export function cardsFromLog(raw: unknown): Card[] | null {
  if (!Array.isArray(raw)) return null
  const cards: Card[] = []
  for (const entry of raw) {
    const card = cardFromLog(entry)
    if (!card) return null
    cards.push(card)
  }
  return cards
}

/** True when both lists hold the same cards, in any order. */
export function sameCards(a: readonly Card[], b: readonly Card[]): boolean {
  if (a.length !== b.length) return false
  const set = new Set(a)
  return b.every(c => set.has(c))
}
