import { describe, expect, it } from 'vitest'
import { apply, reverse } from '../../src/core/math/affine'
import type { CoordinateFrame, ViewportState } from '../../src/types'
import { drawFrameAxes } from '../../src/utils/axesDrawing'
import {
  childrenToWorld, drawnRange, frameAt, frameCorners, frameToScreen, frameToWorld, gridPositions, gridRange3D,
  pixelsPerUnit,
} from '../../src/utils/frameSpace'
import { drawFrameGrid } from '../../src/utils/gridDrawing'
import { makeFrame } from './frameDefaults'

const [WIDTH, HEIGHT] = [800, 600]
const board: ViewportState = { x: 0, y: 0, zoom: 10, gridStep: 1 }
const view = (x: number, y: number, zoom: number): ViewportState => ({ x, y, zoom, gridStep: 1 })
const onScreen = (frame: CoordinateFrame, frames: CoordinateFrame[]) => frameToScreen(frame, frames, board, WIDTH, HEIGHT)
const cornersOf = (frame: CoordinateFrame, frames: CoordinateFrame[]) => frameCorners(frame, frames, board, WIDTH, HEIGHT)

/** Three frames in each other. The two outer ones are zoomed, 2 and 3 times. */
const outer = makeFrame('outer', { bounds: { x: -10, y: -10, width: 20, height: 20 }, viewport: view(0, 0, 2) })
const middle = makeFrame('middle', {
  parentFrameId: 'outer', origin: [1, 1], bounds: { x: 0, y: 0, width: 5, height: 5 }, viewport: view(0, 0, 3),
})
const inner = makeFrame('inner', {
  parentFrameId: 'middle', origin: [1.5, 1.5],
  bounds: { x: 1, y: 1, width: 1, height: 1, frameCoords: { minU: 0, maxU: 1, minV: 0, maxV: 1 } },
})
const nested = [outer, middle, inner]

describe('frames on the screen', () => {
  it('goes through a zoomed and panned parent and comes back (M3)', () => {
    const parent = makeFrame('parent', { viewport: view(1, -1, 2) })
    const child = makeFrame('child', { parentFrameId: 'parent', origin: [3, 1], baseJ: [1, 1] })
    const toScreen = onScreen(child, [parent, child])
    // By hand: [1, 2] is at [6, 3], the parent shows that at [10, 8], and the board has 10 pixels per unit
    expect(apply(toScreen, [1, 2])).toEqual([500, 220])
    const [u, v] = reverse(toScreen)!.point([500, 220])
    expect(u).toBeCloseTo(1, 12)
    expect(v).toBeCloseTo(2, 12)
  })

  it('uses the zoom of every parent for the border of a frame that is three deep', () => {
    // By hand: [1, 1] is the origin of the middle frame and stays, [2, 2] goes to [4, 4]. The outer frame doubles both
    const expected = [[420, 220], [480, 220], [480, 280], [420, 280]]
    expect(cornersOf(inner, nested)).toEqual(expected)
    // The same border without the coordinates in the parent
    const { x, y, width, height } = inner.bounds
    expect(cornersOf({ ...inner, bounds: { x, y, width, height } }, nested)).toEqual(expected)
  })

  it('puts the content of a frame inside its border', () => {
    expect(apply(onScreen(inner, nested), [0, 0])).toEqual([450, 250])
    expect(apply(onScreen(inner, nested), [0.5, 0.5])).toEqual([480, 220])
  })

  it('gives the border of a frame in a skewed parent as a parallelogram', () => {
    const parent = makeFrame('parent', { baseJ: [1, 1] })
    const child = makeFrame('child', {
      parentFrameId: 'parent',
      bounds: { x: 0, y: 0, width: 4, height: 2, frameCoords: { minU: 0, maxU: 2, minV: 0, maxV: 2 } },
    })
    expect(cornersOf(child, [parent, child])).toEqual([[420, 280], [440, 280], [420, 300], [400, 300]])
  })

  it('finds the innermost 2D frame under the pointer', () => {
    const at = (x: number, y: number, frames = nested) => frameAt([x, y], ['2d'], frames, board, WIDTH, HEIGHT)?.id
    expect(at(450, 250)).toBe('inner')
    expect(at(410, 290)).toBe('middle')
    expect(at(310, 210)).toBe('outer')
    expect(at(5, 5)).toBeUndefined()
    // A 3D frame has no place on the board
    expect(at(450, 250, [outer, { ...middle, frameType: '3d' }])).toBe('outer')
  })

  it('does not hang when the parents form a circle, which a damaged board can have', () => {
    const a = makeFrame('a', { parentFrameId: 'b' })
    const b = makeFrame('b', { parentFrameId: 'a' })
    expect(apply(onScreen(a, [a, b]), [0, 0])).toEqual([400, 300])
  })
})

describe('the range of the grid', () => {
  it('covers the whole border of a nested frame', () => {
    const { minU, maxU, minV, maxV } = drawnRange(inner, nested, board, WIDTH, HEIGHT)
    // The border is from -0.5 to 0.5 in both directions, and the margin is at least 20
    expect([minU, maxU, minV, maxV]).toEqual([-20.5, 20.5, -20.5, 20.5])
  })

  it('stays finite with base vectors on one line and with zero vectors', () => {
    for (const [baseI, baseJ] of [[[1, 1], [2, 2]], [[0, 0], [0, 0]]] as [[number, number], [number, number]][]) {
      const flat = makeFrame('flat', { baseI, baseJ })
      expect(Object.values(drawnRange(flat, [flat], board, WIDTH, HEIGHT)).every(Number.isFinite)).toBe(true)
    }
  })

  it('keeps the margin of one direction out of the other', () => {
    const thin = makeFrame('thin', { baseI: [1, 0], baseJ: [0, 1e-11] })
    const { minU, maxU, minV } = drawnRange(thin, [thin], board, WIDTH, HEIGHT)
    expect(maxU - minU).toBe(70)
    expect(minV).toBeLessThan(-1e11)
  })

  it('has a limited number of lines, also for a huge range', () => {
    expect(gridPositions(-2.5, 1.2, 1)).toEqual([-3, -2, -1, 0, 1, 2])
    expect(gridPositions(-7, 7, 5)).toEqual([-10, -5, 0, 5, 10])
    const many = gridPositions(-3e12, 4e12, 1)
    expect(many.length).toBeGreaterThan(1500)
    expect(many.length).toBeLessThan(2010)
    expect(many[0]).toBeLessThanOrEqual(-3e12)
    expect(many[many.length - 1]).toBeGreaterThanOrEqual(4e12)
    for (const [min, max] of [[1e300, 1.1e300], [1e17, 1e17 + 64], [-Infinity, Infinity], [NaN, 1]]) {
      expect(gridPositions(min, max, 1).length).toBeLessThan(2010)
    }
  })

  it('draws the grid and the labels of a frame with a very short base vector', () => {
    for (const [baseI, baseJ] of [[[1, 0], [0, 1e-11]], [[1, 0], [1, 1e-9]]] as [[number, number], [number, number]][]) {
      const thin = makeFrame('thin', { baseI, baseJ })
      let calls = 0
      const ctx = new Proxy({}, { get: () => () => { calls++ }, set: () => true }) as CanvasRenderingContext2D
      drawFrameGrid(ctx, thin, board, WIDTH, HEIGHT, 0, [thin])
      drawFrameAxes(ctx, thin, board, WIDTH, HEIGHT, [thin])
      expect(calls).toBeGreaterThan(100)
      expect(calls).toBeLessThan(30_000)
    }
  })

  it('measures units along rotated base vectors', () => {
    const rotated = makeFrame('rotated', { baseI: [0, 2], baseJ: [-2, 0] })
    expect(pixelsPerUnit(onScreen(rotated, [rotated]))).toBe(20)
  })
})

describe('frames in a 3D view', () => {
  const space = makeFrame('space', { frameType: '3d-viewport', origin: [50, 50], viewport: view(3, 4, 5) })
  const parent = makeFrame('parent', {
    frameType: '3d', mode: '3d', parentFrameId: 'space', origin3D: [0, 0, 1],
    baseI3D: [1, 0, 0], baseJ3D: [1, 1, 0], baseK: [0, 1, 1], viewport: view(1, 0, 2),
  })
  const child = makeFrame('child', { frameType: '3d', mode: '3d', parentFrameId: 'parent', origin3D: [2, 0, 1] })
  const frames = [space, parent, child]

  it('uses the full basis and the zoom of the parents (M2, M3)', () => {
    // By hand: [2, 3, 4] - [1, 0, 0] is [1, 3, 4], which is 1·i + 3·j + 4·k = [4, 7, 4], times 2, plus the origin
    expect(apply(frameToWorld(parent, frames), [2, 3, 4])).toEqual([8, 14, 9])
    // [2, 0, 1] is [2, 0, 0] from the parent, minus the pan [1, 0, 0], times 2
    expect(apply(frameToWorld(child, frames), [0, 0, 0])).toEqual([2, 0, 1])
    expect(apply(frameToWorld(child, frames), [1, 1, 1])).toEqual([4, 2, 3])
  })

  it('does not depend on where the 3D view lies on the board', () => {
    expect(childrenToWorld(space, frames)).toEqual({ origin: [0, 0, 0], basis: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] })
    const moved = [{ ...space, origin: [-7, 3] as [number, number], viewport: view(0, 0, 1) }, parent, child]
    expect(frameToWorld(child, moved)).toEqual(frameToWorld(child, frames))
  })

  it('limits the number of grid lines', () => {
    const range = (size: number) => gridRange3D({ origin: [0, 0, 0], basis: [[size, 0, 0], [0, 1, 0], [0, 0, 1]] })
    expect([0.1, 2, 4.2, 1000].map(range)).toEqual([3, 4, 9, 10])
  })
})
