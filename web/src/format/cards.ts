/**
 * Cards, as this format writes them: rank `23456789TJQKA` + suit `shdc` (`"As"`, `"Td"`).
 */

import type { Card } from './handHistory'

export const RANKS = '23456789TJQKA'
export const SUITS = 'shdc'

/** Normalizes one card string (`"as"`, `"AS"`, `"10s"`) to `"As"`, or null if it is not a card. */
export function normalizeCard(text: string): Card | null {
  const t = text.trim()
  const m = /^(10|[2-9tjqka])([shdc])$/i.exec(t)
  if (!m) return null
  const rank = m[1] === '10' ? 'T' : m[1].toUpperCase()
  return rank + m[2].toLowerCase()
}
