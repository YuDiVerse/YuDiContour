import { describe, expect, it } from 'vitest'
import { draftBasis, frameFromDraft, startDraft, withPoint, type Draft, type Plane } from '../../../src/core/board/draft'
import { draftPoint, problemWith } from '../../../src/core/board/draftPoint'
import { frameSchema } from '../../../src/core/board/schema'
import type { Affine } from '../../../src/core/math/affine'
import { perspectiveCamera } from '../../../src/core/math/camera'
import { cross, dot, type Vec3 } from '../../../src/core/math/vec'

const NONE: Affine<Vec3> = { origin: [0, 0, 0], basis: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] }
const draft = (plane: Plane, ...points: Vec3[]): Draft => ({ ...startDraft('parent', plane), points })
const down = (x: number, y: number) => ({ origin: [x, y, 10] as Vec3, direction: [0, 0, -1] as Vec3 })

describe('a point of a new frame', () => {
  it('lies on the plane and on a step', () => {
    expect(draftPoint(draft('xy'), down(2.2, -0.9), NONE, () => 50, 1, 20)).toEqual([2, -1, 0])
    // 5 pixels are a unit, so 20 pixels are 4 units, and the next step is 5
    expect(draftPoint(draft('xy'), down(7.2, 12.4), NONE, () => 5, 1, 20)).toEqual([5, 10, 0])
    const sideways = { origin: [3.1, 10, 1.8] as Vec3, direction: [0, -1, 0] as Vec3 }
    expect(draftPoint(draft('xz'), sideways, NONE, () => 50, 1, 20)).toEqual([3, 0, 2])
    // Along the plane there is no point
    expect(draftPoint(draft('xy'), sideways, NONE, () => 50, 1, 20)).toBeNull()
  })

  it('is in the coordinates of a skewed parent, and i and j start at the height of the origin', () => {
    const parent: Affine<Vec3> = { origin: [1, 0, 0], basis: [[2, 0, 0], [1, 1, 0], [0, 0, 1]] }
    // 1 + 2·3 + 2 = 9
    expect(draftPoint(draft('xy'), down(9.1, 2.1), parent, () => 50, 1, 20)).toEqual([3, 2, 0])
    expect(draftPoint(draft('xy', [1, 1, 4]), { origin: [9, 2, 10], direction: [0, 0, -1] }, parent, () => 50, 1, 20)).toEqual([3, 2, 4])
  })

  it('leaves the plane for k', () => {
    const three = draft('xy', [1, 1, 0], [2, 1, 0], [1, 2, 0])
    expect(draftPoint(three, { origin: [1.2, 10, 3.1], direction: [0, -1, 0] }, NONE, () => 50, 1, 20)).toEqual([1, 1, 3])
  })
})

it('needs only the place under the pointer in front of the camera, and not the origin', () => {
  // The camera is at y = 5 and looks along y, so the origin of the parent is behind it
  const camera = perspectiveCamera({ position: [0, 5, 2], target: [0, 10, 0], fov: 45, near: 0.1, far: 100 }, { width: 400, height: 400 })
  expect(camera.pixelsAt([0, 0, 0])).toBeLessThan(0)
  const { x, y } = camera.project([1, 9, 0])!
  expect(draftPoint(draft('xy'), camera.ray(x, y), NONE, camera.pixelsAt, 1, 20)).toEqual([1, 9, 0])
  // k would go through a point beside the camera
  expect(draftPoint(draft('xy', [0, 0, 0], [1, 0, 0], [0, 1, 0]), camera.ray(200, 200), NONE, camera.pixelsAt, 1, 20)).toBeNull()
})

describe('a new frame', () => {
  it.each(['xy', 'xz', 'yz'] as const)('gets right-handed usual vectors on the plane %s', plane => {
    for (const points of [[[1, 2, 3]], [[1, 2, 3], plane === 'yz' ? [1, 2, 5] : [4, 2, 3]]] as Vec3[][]) {
      const [i, j, k] = draftBasis(draft(plane, ...points))
      expect(dot(cross(i, j), k)).toBeGreaterThan(0)
      expect(dot(i, j)).toBeCloseTo(0, 12)
    }
    const made = frameFromDraft(draft(plane, [1, 2, 3]), 'new')!
    expect(frameSchema.safeParse(made).success).toBe(true)
    expect(made).toMatchObject({ id: 'new', parentId: 'parent', mode: '3d', origin: [1, 2, 3] })
  })

  it('has exactly the chosen vectors', () => {
    const chosen = draft('xy', [1, 1, 0], [3, 1, 0], [2, 4, 0], [1, 1, -2])
    expect(frameFromDraft(chosen, 'new')!.basis).toEqual([[2, 0, 0], [1, 3, 0], [0, 0, -2]])
    expect(frameFromDraft(draft('xy'), 'new')).toBeNull()
  })

  it('refuses vectors without a length and on one line', () => {
    expect(problemWith(draft('xy'), [0, 0, 0])).toBeNull()
    expect(problemWith(draft('xy', [1, 1, 0]), [1, 1, 0])).toMatch(/needs a length/)
    expect(problemWith(draft('xy', [1, 1, 0], [2, 2, 0]), [0, 0, 0])).toMatch(/must not lie on one line/)
    expect(problemWith(draft('xy', [1, 1, 0], [2, 2, 0]), [0, 1, 0])).toBeNull()
    expect(withPoint(draft('xy', [1, 1, 0]), [2, 1, 0]).points).toHaveLength(2)
  })
})
