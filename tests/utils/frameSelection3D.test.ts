import { describe, expect, it } from 'vitest'
import type { CameraState, CoordinateFrame, Point3D } from '../../src/types'
import { selectFrame3D } from '../../src/utils/frameSelection3D'
import { makeFrame } from './frameDefaults'

const frame3D = (id: string, origin3D: Point3D, parts: Partial<CoordinateFrame> = {}) =>
  makeFrame(id, { frameType: '3d', mode: '3d', origin3D, ...parts })

const camera: CameraState = { position: [5, 5, 5], target: [0, 0, 0], up: [0, 1, 0], fov: 75, near: 0.1, far: 1000 }

/** What is in the middle of the screen. */
const select = (frames: CoordinateFrame[], view = camera) => selectFrame3D(400, 300, frames, view, 800, 600)

describe('selecting a 3D frame', () => {
  it('selects the frame under the pointer', () => {
    expect(select([frame3D('a', [0, 0, 0])])).toBe('a')
  })

  it('selects nothing beside a frame, or when there are only 2D frames', () => {
    expect(select([frame3D('a', [100, -100, 100])])).toBeNull()
    expect(select([makeFrame('a')])).toBeNull()
  })

  it('selects the nearest of two frames, in any order', () => {
    // The camera sees the plane z = 1 of the second frame before the origin
    const [far, near] = [frame3D('far', [0, 0, 0]), frame3D('near', [0, 0, 1])]
    expect(select([far, near])).toBe('near')
    expect(select([near, far])).toBe('near')
  })

  it('knows the edges of a skewed grid', () => {
    const skewed = frame3D('a', [0, 0, 0], { baseI3D: [1, 0, 0], baseJ3D: [3, 1, 0], baseK: [0, 0, 1] })
    const above = (x: number, y: number): CameraState => ({ ...camera, position: [x, y, 30], target: [x, y, 0] })
    // The grid goes to 7 in both directions. 5·i + 5·j is inside, and 0·i + 9·j is outside
    expect(select([skewed], above(20, 5))).toBe('a')
    expect(select([skewed], above(27, 9))).toBeNull()
  })

  it('selects a nested frame where its zoomed parent shows it', () => {
    const parent = frame3D('parent', [0, 0, 0], { viewport: { x: 0, y: 0, zoom: 20, gridStep: 1 } })
    const child = frame3D('child', [5, 0, 0], { parentFrameId: 'parent' })
    const above = (x: number): CameraState => ({ ...camera, position: [x, 0.5, 30], target: [x, 0.5, 0], up: [0, 1, 0] })
    const at = (x: number) => select([child], above(x))
    // Without the parent it is at x = 5
    expect(at(5)).toBe('child')
    expect(at(100)).toBeNull()
    expect(selectFrame3D(400, 300, [child, { ...parent, mode: '2d' }], above(100), 800, 600)).toBe('child')
  })
})
