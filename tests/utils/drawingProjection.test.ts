import { describe, expect, it } from 'vitest'
import type { CameraState } from '../../src/types'
import { projectToLine, projectToPlane } from '../../src/utils/drawingProjection'
import { makeFrame } from './frameDefaults'

const [WIDTH, HEIGHT] = [800, 600]
// 45 degrees above the ground. The picture is 90 degrees high, so its top edge is horizontal
const camera: CameraState = { position: [0, 10, 10], target: [0, 0, 0], up: [0, 1, 0], fov: 90, near: 0.1, far: 1000 }

const expectNear = (actual: number[] | null, expected: number[]) => {
  expect(actual).not.toBeNull()
  actual!.forEach((value, index) => expect(value).toBeCloseTo(expected[index], 10))
}

describe('drawing in 3D', () => {
  it('finds the ground under the pointer', () => {
    expectNear(projectToPlane([400, 300], null, [], camera, WIDTH, HEIGHT), [0, 0, 0])
    // The bottom edge looks straight down
    expectNear(projectToPlane([400, 600], null, [], camera, WIDTH, HEIGHT), [0, 0, 10])
  })

  it('finds nothing above the horizon or very far away', () => {
    expect(projectToPlane([400, -10], null, [], camera, WIDTH, HEIGHT)).toBeNull()
    expect(projectToPlane([400, 1], null, [], camera, WIDTH, HEIGHT)).toBeNull()
  })

  it('finds the plane of a skewed parent frame', () => {
    const parent = makeFrame('parent', {
      frameType: '3d', mode: '3d', origin3D: [0, 0, 5], baseI3D: [1, 0, 0], baseJ3D: [1, 1, 0], baseK: [0, 0, 1],
    })
    // The plane z = 5 is half way to the target
    expectNear(projectToPlane([400, 300], parent, [parent], camera, WIDTH, HEIGHT), [0, 5, 5])
  })

  it('finds nothing far away on the plane of a parent frame', () => {
    // The plane z = 5 of the parent is 5 in front of the camera. The bottom edge looks straight down,
    // so it never meets that plane, and the rows just above it meet it very far down
    const parent = makeFrame('parent', {
      frameType: '3d', mode: '3d', origin3D: [0, 0, 5], baseI3D: [1, 0, 0], baseJ3D: [0, 1, 0], baseK: [0, 0, 1],
    })
    const at = (y: number) => projectToPlane([400, y], parent, [parent], camera, WIDTH, HEIGHT)
    expectNear(at(300), [0, 5, 5])
    expect(at(599)).toBeNull()
    // At 0.9 of the way to the bottom the ray goes 1.9 down for each 0.1 forward, which is 95 in total
    expectNear(at(570), [0, -85, 5])
    expect(at(575)).toBeNull()
  })

  it('finds the nearest point of a line', () => {
    const front: CameraState = { ...camera, position: [0, 0, 10] }
    // 10 away and 90 degrees high, so 300 pixels are 10 units. The length of the direction does not matter
    for (const direction of [[0, 1, 0], [0, -7, 0]] as [number, number, number][]) {
      expectNear(projectToLine([400, 150], [0, 1, 0], direction, front, WIDTH, HEIGHT), [0, 5, 0])
      // Beside the line the ray goes along [1/3, -0.3, -1]. It is nearest after 10 / (1 + 1/9) = 9 units
      expectNear(projectToLine([500, 390], [0, 1, 0], direction, front, WIDTH, HEIGHT), [0, -2.7, 0])
    }
  })
})
