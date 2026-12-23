import { describe, expect, it } from 'vitest'
import { apply } from '../../src/core/math/affine'
import type { ViewportState } from '../../src/types'
import { childrenToWorld, frameToWorld, gridRange3D } from '../../src/utils/frameSpace'
import { makeFrame } from './frameDefaults'

const view = (x: number, y: number, zoom: number): ViewportState => ({ x, y, zoom, gridStep: 1 })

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
    // [2, 0, 1] of the parent, minus the pan, is 1·i + 1·k = [1, 1, 1], times 2, plus the origin
    expect(apply(frameToWorld(child, frames), [0, 0, 0])).toEqual([2, 2, 3])
    // [3, 1, 2] of the parent, minus the pan, is 2·i + 1·j + 2·k = [3, 3, 2]
    expect(apply(frameToWorld(child, frames), [1, 1, 1])).toEqual([6, 6, 5])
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
