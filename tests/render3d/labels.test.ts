import { describe, expect, it } from 'vitest'
import { DEFAULT_CAMERA } from '../../src/core/board/create'
import type { Camera } from '../../src/core/board/schema'
import { cameraFor, spaceOf } from '../../src/core/board/space'
import { apply } from '../../src/core/math/affine'
import type { Vec3 } from '../../src/core/math/vec'
import { spaceLabels } from '../../src/render3d/labels'
import { frame } from '../core/board/helpers'

const SIZE = { width: 640, height: 480 }
const ALL = { min: [0, 0], max: [640, 480] } as { min: [number, number]; max: [number, number] }

function labelsFor(camera: Camera, basis: [Vec3, Vec3, Vec3] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]], up: 'y' | 'z' = 'z') {
  const root = frame('root', null, { mode: '3d', camera, basis })
  const [space] = spaceOf([root], root)
  const view = cameraFor(camera, up, SIZE)
  return { view, space, labels: spaceLabels(space, view, SIZE, ALL, text => 7 * text.length) }
}
const looks: [string, Camera][] = [
  ['the usual view', DEFAULT_CAMERA],
  ['parallel lines', { ...DEFAULT_CAMERA, isOrthographic: true }],
  ['a small scale', { position: [1.2e-4, 0.7e-4, 0.8e-4], target: [0, 0, 0] }],
  ['a large scale', { position: [-3e6, 2e6, 1e6], target: [0, 1000, 0] }],
]

describe('the numbers in space', () => {
  it.each(looks)('stand beside the point that they name for %s', (_, camera) => {
    const { view, space, labels } = labelsFor(camera, [[1, 0, 0], [0.5, 1, 0], [0, 0, 2]])
    const numbers = labels.filter(({ axis, text }) => axis !== null && !/[xyz]/.test(text))
    expect(numbers.length).toBeGreaterThan(8)
    for (const { axis, text, x, y, width } of numbers) {
      const point = [0, 0, 0] as Vec3
      point[axis!] = Number(text.replace('−', '-'))
      const at = view.project(apply(space.toWorld, point))!
      expect(Math.hypot(x - at.x, y - at.y)).toBeLessThan(20 + width)
    }
  })

  it('name each axis once', () => {
    const names = labelsFor(DEFAULT_CAMERA).labels.filter(({ text }) => /[xyz]/.test(text))
    expect(names.map(({ text }) => text).sort()).toEqual(['x', 'y', 'z'])
    // z is up: its name is above the middle
    expect(names.find(({ text }) => text === 'z')!.y).toBeLessThan(100)
  })

  it('leave out an axis that points at the viewer', () => {
    const { labels } = labelsFor({ position: [0, 0, 10], target: [0, 0, 0] })
    expect(labels.some(({ axis }) => axis === 2)).toBe(false)
    expect(labels.some(({ axis }) => axis === 0)).toBe(true)
  })
})
