import { act, fireEvent, render } from '@testing-library/react'
import { afterEach, describe, it, expect, vi } from 'vitest'
import Canvas from '../../src/components/Canvas'

describe('Canvas while the page is pinched', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('leaves gestures to the browser until the page is back to its normal size', () => {
    const visualViewport = Object.assign(new EventTarget(), { scale: 1 })
    vi.stubGlobal('visualViewport', visualViewport)
    const onViewportChange = vi.fn()
    const { container } = render(
      <Canvas viewport={{ x: 0, y: 0, zoom: 50, gridStep: 1 }} onViewportChange={onViewportChange} frames={[]} />
    )
    const canvas = container.querySelector('canvas')!
    const pinchTo = (scale: number) => act(() => {
      visualViewport.scale = scale
      visualViewport.dispatchEvent(new Event('resize'))
    })

    expect(canvas.style.touchAction).toBe('none')

    pinchTo(3)
    expect(canvas.style.touchAction).toBe('auto')
    // True means that nothing called preventDefault, so the browser may zoom the page
    expect(fireEvent.wheel(canvas, { deltaY: 10, ctrlKey: true })).toBe(true)
    expect(onViewportChange).not.toHaveBeenCalled()

    pinchTo(1)
    expect(canvas.style.touchAction).toBe('none')
    expect(fireEvent.wheel(canvas, { deltaY: 10 })).toBe(false)
    expect(onViewportChange).toHaveBeenCalled()
  })
})
