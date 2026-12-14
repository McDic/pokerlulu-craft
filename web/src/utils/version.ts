/**
 * The version the header shows: the commit the page was built from, as Pokercraft Local does it.
 * `a1b2c3d (2026-12-15 06:05:09)`, the time in the viewer's own time zone, linked to the commit.
 */

const REPO_URL = 'https://github.com/McDic/pokerlulu-craft'

export interface BuildVersion {
  text: string
  url: string
}

/** Null when the build did not know its commit (not built from a git checkout). */
export function buildVersion(hash: string, timestamp: number): BuildVersion | null {
  if (!hash || hash === 'unknown' || !timestamp) return null
  const d = new Date(timestamp * 1000)
  const pad = (n: number) => String(n).padStart(2, '0')
  const when =
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ` +
    `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
  return { text: `${hash} (${when})`, url: `${REPO_URL}/commit/${hash}` }
}
