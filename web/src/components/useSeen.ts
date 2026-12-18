import { useEffect, useState } from 'react'
import type { RefObject } from 'react'

/**
 * Whether the element has come within `margin` of the screen at least once: for work worth
 * starting only once its result could be looked at. It stays true from then on.
 *
 * Where there is no IntersectionObserver (jsdom, which the tests run in), it is seen at once.
 */
export function useSeen(ref: RefObject<Element | null>, margin = '200px'): boolean {
  const [seen, setSeen] = useState(() => typeof IntersectionObserver === 'undefined')
  useEffect(() => {
    const element = ref.current
    if (seen || !element) return
    const observer = new IntersectionObserver(
      entries => {
        if (entries.some(e => e.isIntersecting)) {
          setSeen(true)
          observer.disconnect()
        }
      },
      { rootMargin: margin }
    )
    observer.observe(element)
    return () => observer.disconnect()
  }, [seen, ref, margin])
  return seen
}
