import { render } from '@testing-library/react'
import type { ComponentProps } from 'react'
import { describe, expect, it, vi } from 'vitest'
import type CanvasRenderer from '../../src/components/CanvasRenderer'
import MaximizedFrameView from '../../src/components/MaximizedFrameView'
import { apply } from '../../src/core/math/affine'
import { frameAt, frameToScreen } from '../../src/utils/frameSpace'
import { makeFrame } from '../utils/frameDefaults'

type Props = ComponentProps<typeof CanvasRenderer>
const shown = vi.hoisted(() => ({ props: null as unknown }))
vi.mock('../../src/components/CanvasRenderer', () => ({
  default: (props: unknown) => {
    shown.props = props
    return null
  },
}))

describe('MaximizedFrameView', () => {
  const frame = makeFrame('frame', {
    origin: [7, -3], baseI: [1, 0.5], isMaximized: true,
    maximizedViewport: { x: 2, y: 1, zoom: 100, gridStep: 1 },
  })
  const child = makeFrame('child', { parentFrameId: 'frame', origin: [8, -2] })

  const show = () => {
    render(<MaximizedFrameView frame={frame} allFrames={[frame, child]} onMinimize={() => {}} />)
    const { frames, viewport, selectedFrameId } = shown.props as Required<Props>
    const at = (id: string, p: [number, number]) =>
      apply(frameToScreen(frames.find(f => f.id === id)!, frames, viewport, 800, 600), p)
    return { frames, viewport, selectedFrameId, at }
  }

  it('shows the centre of the view in the middle, with the zoom in pixels per unit', () => {
    const { at } = show()
    expect(at('frame', [2, 1])).toEqual([400, 300])
    // One unit along i is [1, 0.5] · 100 pixels, and y goes up
    expect(at('frame', [3, 1])).toEqual([500, 250])
  })

  it('shows a nested frame where it lies in the maximized one', () => {
    const { at } = show()
    // By hand: the child is [1, 1] from the origin, which is 1·i + 0.5·j in the frame
    expect(at('child', [0, 0])).toEqual(at('frame', [1, 0.5]))
  })

  it('fills the view, so that the wheel and dragging always reach the frame', () => {
    const { frames, viewport, selectedFrameId } = show()
    for (const p of [[1, 1], [799, 1], [1, 599]] as [number, number][]) {
      expect(frameAt(p, ['2d'], frames, viewport, 800, 600)?.id).toBe('frame')
    }
    expect(selectedFrameId).toBe('frame')
  })
})
