import { Suspense } from 'react'
import { render, screen } from '@testing-library/react'
import { describe, it, expect, vi } from 'vitest'
import { lazyPart } from '../../src/components/lazyPart'

describe('lazyPart', () => {
  it('shows the component once it is loaded', async () => {
    const Part = lazyPart('test part', async () => ({ default: ({ text }: { text: string }) => <p>{text}</p> }))
    render(<Suspense fallback="Loading"><Part text="ready" /></Suspense>)
    expect(await screen.findByText('ready')).toBeInTheDocument()
  })

  it('shows a message in its own place when the download fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const Part = lazyPart<object>('test part', () => Promise.reject(new Error('offline')))
    render(<><p>the rest</p><Suspense fallback="Loading"><Part /></Suspense></>)
    expect(await screen.findByRole('alert')).toHaveTextContent('The test part could not be loaded')
    expect(screen.getByText('the rest')).toBeInTheDocument()
  })
})
