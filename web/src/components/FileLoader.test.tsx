import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { FileLoader } from './FileLoader'

const props = { onFiles: () => {}, onClear: () => {}, hands: 3, lastImport: { added: 3, duplicates: 0 } }

describe('FileLoader', () => {
  it('lets Clear wait for a load in progress, which would otherwise put the hands back', () => {
    const { rerender } = render(<FileLoader {...props} busy />)
    expect((screen.getByText('Clear') as HTMLButtonElement).disabled).toBe(true)
    rerender(<FileLoader {...props} busy={false} />)
    expect((screen.getByText('Clear') as HTMLButtonElement).disabled).toBe(false)
  })
})
