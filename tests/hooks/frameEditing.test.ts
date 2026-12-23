import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { Frame } from '../../src/core/board/schema'
import { apply } from '../../src/core/math/affine'
import { useCanvasDrawing2D } from '../../src/hooks/useCanvasDrawing2D'
import { useCanvasDrawing3D } from '../../src/hooks/useCanvasDrawing3D'
import { useCanvasPanning } from '../../src/hooks/useCanvasPanning'
import { toCoordinateFrame } from '../../src/store/coordinateFrames'
import type { CameraState, CoordinateFrame, Point2D, ViewportState } from '../../src/types'
import { frameCorners, frameToScreen, frameToWorld } from '../../src/utils/frameSpace'
import { zoomBoard, zoomFrame } from '../../src/utils/viewZoom'
import { makeFrame } from '../utils/frameDefaults'

const SIZE = [800, 600] as const
const board: ViewportState = { x: 2, y: 1, zoom: 50, gridStep: 1 }
const view = (x: number, y: number, zoom: number): ViewportState => ({ x, y, zoom, gridStep: 1 })

const outer = makeFrame('outer', { origin: [1, 0], viewport: view(1, -1, 2) })
const inner = makeFrame('inner', {
  parentFrameId: 'outer', origin: [2, 0], baseI: [1, 0.5], baseJ: [-0.5, 1], viewport: view(0, 1, 0.5),
  bounds: { x: 0, y: -2, width: 4, height: 4 },
})
const frames = [outer, inner]

const near = (actual: Point2D, expected: Point2D) => {
  expect(actual[0]).toBeCloseTo(expected[0], 8)
  expect(actual[1]).toBeCloseTo(expected[1], 8)
}

const withViewport = (frame: CoordinateFrame, viewport: ViewportState | null) => ({ ...frame, viewport: viewport! })

describe('zooming', () => {
  it('keeps the point under the pointer, in a nested frame and on the board', () => {
    const p: Point2D = [430, 210]
    const content: Point2D = [3, -2]
    const before = apply(frameToScreen(inner, frames, board, ...SIZE), content)
    const zoomed = withViewport(inner, zoomFrame(p, 3, inner, frames, board, ...SIZE))
    expect(zoomed.viewport.zoom).toBeCloseTo(1.5, 12)
    const after = apply(frameToScreen(zoomed, [outer, zoomed], board, ...SIZE), content)
    // Everything moves away from the pointer, three times as far
    near(after, [p[0] + 3 * (before[0] - p[0]), p[1] + 3 * (before[1] - p[1])])

    // By hand: the pointer is at [2.6, 2.8], and that point stays when a unit takes 100 pixels
    const zoomedBoard = zoomBoard(p, 100, board, ...SIZE)!
    near([zoomedBoard.x, zoomedBoard.y], [2.3, 1.9])
  })

  it('stops at the limits, which are those of the board for a maximized frame', () => {
    const zoomOf = (frame: CoordinateFrame, factor: number) =>
      zoomFrame([0, 0], factor, frame, [frame], board, ...SIZE)?.zoom
    expect(zoomOf(outer, 100)).toBe(10)
    expect(zoomOf(outer, 0.001)).toBe(0.1)
    expect(zoomOf({ ...outer, viewport: view(0, 0, 10) }, 2)).toBeUndefined()
    expect(zoomOf({ ...outer, isMaximized: true, viewport: view(0, 0, 60) }, 2)).toBe(120)
  })

  it('still zooms a frame with its base vectors on one line', () => {
    const flat = makeFrame('flat', { baseI: [1, 1], baseJ: [2, 2], viewport: view(3, 4, 1) })
    expect(zoomFrame([10, 10], 2, flat, [flat], board, ...SIZE)).toEqual(view(3, 4, 2))
  })
})

describe('panning', () => {
  it('moves the content of a nested frame with the pointer', () => {
    const onFrameViewportChange = vi.fn()
    const { result } = renderHook(() => useCanvasPanning({
      viewport: board, frames, onFrameViewportChange, containerRef: { current: null },
    }))
    result.current.startPanning(400, 300, inner, ...SIZE)
    result.current.updatePanning(437, 281, ...SIZE)
    const moved = withViewport(inner, onFrameViewportChange.mock.calls[0][1])
    const [x, y] = apply(frameToScreen(inner, frames, board, ...SIZE), [1, 1])
    near(apply(frameToScreen(moved, [outer, moved], board, ...SIZE), [1, 1]), [x + 37, y - 19])
  })
})

describe('drawing a new frame', () => {
  const draw = (existing: CoordinateFrame[], from: Point2D, to: Point2D) => {
    const onFrameCreated = vi.fn()
    const { result } = renderHook(() => useCanvasDrawing2D({
      isDrawing: true, viewport: board, frames: existing, onFrameCreated,
    }))
    act(() => result.current.handleMouseDown(...from, ...SIZE))
    act(() => result.current.handleMouseMove(...to, ...SIZE))
    act(() => result.current.handleMouseUp(...to, ...SIZE))
    const created = onFrameCreated.mock.calls[0]?.[0] as Frame | undefined
    // The way back to the form that the drawing code reads
    return created && ([toCoordinateFrame(created), created.parentId] as const)
  }

  it('puts it where it was drawn, inside two zoomed, panned and skewed frames', () => {
    const toScreen = frameToScreen(inner, frames, board, ...SIZE)
    // Grid points of the inner frame
    const [from, to] = [apply(toScreen, [-1, 0]), apply(toScreen, [1, 2])]
    const [frame, parentId] = draw(frames, from, to)!
    expect(parentId).toBe('inner')
    expect(frame.bounds).toEqual({ x: -1, y: expect.closeTo(0, 12), width: 2, height: expect.closeTo(2, 12) })
    expect([frame.baseI, frame.baseJ]).toEqual([[1, 0], [0, 1]])
    const border = frameCorners(frame, [...frames, frame], board, ...SIZE)
    near(border[1], to)
    near(border[3], from)
    // The origin of the new frame is the middle of what was drawn
    near(apply(frameToScreen(frame, [...frames, frame], board, ...SIZE), [0, 0]), [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2])
  })

  it('snaps to the grid of the board outside of the frames', () => {
    // By hand: the screen point is x = 2 + (px - 400) / 50, y = 1 - (py - 300) / 50
    const [frame, parentId] = draw([], [400, 300], [503, 195])!
    expect(parentId).toBeNull()
    expect(frame.bounds).toEqual({ x: 2, y: 1, width: 2, height: 2 })
    expect(frame.origin).toEqual([3, 2])
  })

  it('uses the frame around a frame whose base vectors are on one line', () => {
    const flat = { ...inner, baseJ: inner.baseI }
    const [from, to] = [[0, 0], [1, 1]].map(p => apply(frameToScreen(outer, [outer], board, ...SIZE), p as Point2D))
    expect(draw([{ ...outer, bounds: { x: -50, y: -50, width: 100, height: 100 } }, { ...flat, bounds: { x: -20, y: -20, width: 40, height: 40 } }], from, to)?.[1]).toBe('outer')
  })

  it('makes no frame without a size', () => {
    expect(draw([], [400, 300], [402, 100])).toBeUndefined()
  })

  it('puts a 3D frame where it was drawn, inside a zoomed and panned parent', () => {
    const camera3D: CameraState = { position: [0, 0, 10], target: [0, 0, 0], up: [0, 1, 0], fov: 90, near: 0.1, far: 1000 }
    const parent = makeFrame('parent', { frameType: '3d', mode: '3d', origin3D: [0, 0, 0], viewport: view(1, 0, 2) })
    const onFrameCreated = vi.fn()
    const { result } = renderHook(() => useCanvasDrawing3D({
      isDrawing: true, viewport: { ...board, camera3D }, frames: [parent], onFrameCreated,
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
})
