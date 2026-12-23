import { act, renderHook } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import type { Frame } from '../../src/core/board/schema'
import { useCanvasDrawing3D } from '../../src/hooks/useCanvasDrawing3D'
import { toCoordinateFrame } from '../../src/store/coordinateFrames'
import type { CameraState } from '../../src/types'
import { frameToWorld } from '../../src/utils/frameSpace'
import { makeFrame } from '../utils/frameDefaults'

const SIZE = [800, 600] as const

it('puts a 3D frame where it was drawn, inside a zoomed and panned parent', () => {
  const camera3D: CameraState = { position: [0, 0, 10], target: [0, 0, 0], up: [0, 1, 0], fov: 90, near: 0.1, far: 1000 }
  const parent = makeFrame('parent', { frameType: '3d', mode: '3d', origin3D: [0, 0, 0], viewport: { x: 1, y: 0, zoom: 2, gridStep: 1 } })
  const onFrameCreated = vi.fn()
  const { result } = renderHook(() => useCanvasDrawing3D({
    isDrawing: true, viewport: { x: 2, y: 1, zoom: 50, gridStep: 1, camera3D }, frames: [parent], onFrameCreated,
  }))
  // 300 pixels are 10 units here, so the first point is [2, 0, 0] and then it is moved up to y = 3
  act(() => result.current.handleMouseDown(460, 300, ...SIZE))
  act(() => result.current.handleMouseUp(460, 300, ...SIZE))
  act(() => result.current.handleMouseMove(460, 210, ...SIZE))
  act(() => result.current.handleMouseUp(460, 210, ...SIZE))
  const created = onFrameCreated.mock.calls[0][0] as Frame
  const [frame, parentId] = [toCoordinateFrame(created, '3d'), created.parentId]
  expect(parentId).toBe('parent')
  // By hand: [2, 3, 0] is twice [1, 1.5, 0], and the pan is [1, 0, 0]
  const expected = [2, 1.5, 0]
  frame.origin3D!.forEach((value: number, index: number) => expect(value).toBeCloseTo(expected[index], 10))
  const shown = frameToWorld(frame, [parent, frame]).origin
  shown.forEach((value, index) => expect(value).toBeCloseTo([2, 3, 0][index], 10))
})
