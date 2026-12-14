import { describe, expect, it } from 'vitest'
import { buildVersion } from './version'

describe('buildVersion', () => {
  it('shows the short hash and the commit time, linked to the commit', () => {
    // Built from local time, so the expectation holds in any time zone the tests run in.
    const at = new Date(2026, 11, 15, 6, 5, 9).getTime() / 1000
    expect(buildVersion('a1b2c3d', at)).toEqual({
      text: 'a1b2c3d (2026-12-15 06:05:09)',
      url: 'https://github.com/McDic/pokerlulu-craft/commit/a1b2c3d',
    })
  })

  it('has nothing to show for a build outside a git checkout', () => {
    expect(buildVersion('unknown', 0)).toBeNull()
    expect(buildVersion('', 1_765_000_000)).toBeNull()
  })

  it('is what this build was given', () => {
    // vite.config.ts injects the commit; inside this repository it is always known.
    expect(__GIT_HASH__).toMatch(/^[0-9a-f]{7,}$/)
    expect(__GIT_TIMESTAMP__).toBeGreaterThan(1_700_000_000)
  })
})
