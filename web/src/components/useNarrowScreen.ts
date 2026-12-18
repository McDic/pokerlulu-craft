import { useSyncExternalStore } from 'react'

/** The phone breakpoint App.css lays the page out by. */
const QUERY = '(max-width: 640px)'

// jsdom, which the tests run in, has no matchMedia: there the screen counts as wide.
const supported = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function'

function subscribe(onChange: () => void): () => void {
  if (!supported()) return () => {}
  const list = window.matchMedia(QUERY)
  list.addEventListener('change', onChange)
  return () => list.removeEventListener('change', onChange)
}

/**
 * Whether the page is laid out for a phone. For chart text that CSS cannot reach, such as a
 * Plotly tooltip, which would otherwise come out wider than the chart.
 */
export function useNarrowScreen(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => supported() && window.matchMedia(QUERY).matches,
    () => false
  )
}
