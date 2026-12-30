import { describe, expect, it } from 'vitest'
import { orthographicCamera, perspectiveCamera } from '../../../src/core/math/camera'
import { fittedTo, orbited, pannedInSpace, seenFrom, zoomedInSpace, type Look } from '../../../src/core/math/orbit'
import { add, distance, scale, subtract, type Vec2, type Vec3 } from '../../../src/core/math/vec'
import { between, randomVec, seededRandom } from './helpers'

const Z: Vec3 = [0, 0, 1]
const Y: Vec3 = [0, 1, 0]
const SIZE = { width: 800, height: 500 }
const cameras = { perspective: perspectiveCamera, parallel: orthographicCamera }
const viewOf = ({ position, target }: Look, up = Z) => ({ position, target, up, fov: 45, near: 0.01, far: 1e4 })
const close = (actual: Vec3, expected: Vec3, digits = 10) => actual.forEach((value, axis) => expect(value).toBeCloseTo(expected[axis], digits))

const randomLook = (random: () => number): Look => {
  const target = randomVec<Vec3>(random, 3, 5)
  return { target, position: add(target, [between(random, 1, 9), between(random, 1, 9), between(random, -6, 6)]) }
}

describe('turning', () => {
  it('goes around the target by the angle', () => {
    const from: Look = { position: [5, 0, 0], target: [0, 0, 0] }
    close(orbited(from, Z, Math.PI / 2, 0).position, [0, 5, 0])
    close(orbited(from, Z, 0, Math.PI / 6).position, [5 * Math.cos(Math.PI / 6), 0, 2.5])
    // With y up, x turns to -z
    close(orbited(from, Y, Math.PI / 2, 0).position, [0, 0, -5])
    close(orbited({ position: [6, 2, 3], target: [1, 2, 3] }, Z, Math.PI, 0).position, [-4, 2, 3])
  })

  it('stops above and below, and can come back', () => {
    const up = orbited({ position: [3, 0, 4], target: [0, 0, 0] }, Z, 0, 10)
    expect(up.position[2]).toBeCloseTo(5, 6)
    expect(up.position[0]).toBeGreaterThan(0)
    close(orbited(up, Z, 0, Math.atan2(4, 3) - Math.PI / 2 + 1e-4).position, [3, 0, 4], 8)
  })

  it('keeps the distance and the target', () => {
    const random = seededRandom(1)
    for (let index = 0; index < 50; index++) {
      const look = randomLook(random)
      const next = orbited(look, index % 2 ? Z : Y, between(random, -7, 7), between(random, -2, 2))
      expect(next.target).toEqual(look.target)
      expect(distance(next.position, look.target)).toBeCloseTo(distance(look.position, look.target), 10)
    }
  })
})

describe.each(Object.entries(cameras))('looking around with a %s camera', (_, makeCamera) => {
  it('moves the target with the pointer', () => {
    const random = seededRandom(2)
    for (let index = 0; index < 50; index++) {
      const look = randomLook(random)
      const from: Vec2 = [between(random, 100, 700), between(random, 100, 400)]
      const to: Vec2 = [from[0] + 60, from[1] - 35]
      const next = pannedInSpace(look, makeCamera(viewOf(look), SIZE), from, to)
      close(subtract(next.position, next.target), subtract(look.position, look.target))
      const at = makeCamera(viewOf(next), SIZE).project(look.target)!
      expect([at.x, at.y]).toEqual([expect.closeTo(460, 6), expect.closeTo(215, 6)])
    }
  })

  it('zooms at the pointer', () => {
    const random = seededRandom(3)
    for (let index = 0; index < 50; index++) {
      const look = randomLook(random)
      const camera = makeCamera(viewOf(look), SIZE)
      const at: Vec2 = [between(random, 0, 800), between(random, 0, 500)]
      // A point as deep as the target, under the pointer
      const { origin, direction } = camera.ray(...at)
      const [, , back] = camera.axes
      const depth = subtract(look.target, origin).reduce((sum, value, axis) => sum + value * back[axis], 0) / direction.reduce((sum, value, axis) => sum + value * back[axis], 0)
      const point = add(origin, scale(direction, depth))
      const next = zoomedInSpace(look, camera, at, 1.7, [1e-3, 1e3])
      expect(distance(next.position, next.target)).toBeCloseTo(distance(look.position, look.target) / 1.7, 10)
      const after = makeCamera(viewOf(next), SIZE)
      const now = after.project(point)!
      expect([now.x, now.y]).toEqual([expect.closeTo(at[0], 5), expect.closeTo(at[1], 5)])
      expect(after.pixelsAt(next.target) / camera.pixelsAt(look.target)).toBeCloseTo(1.7, 8)
    }
  })

  it('stays between the nearest and the farthest distance', () => {
    const look: Look = { position: [0, -10, 0], target: [0, 0, 0] }
    const camera = makeCamera(viewOf(look), SIZE)
    const far = zoomedInSpace(look, camera, [400, 250], 1e-9, [1, 20])
    const near = zoomedInSpace(look, camera, [400, 250], 1e9, [1, 20])
    close(far.position, [0, -20, 0])
    close(near.position, [0, -1, 0])
  })
})

describe('views', () => {
  it.each([['z', Z], ['y', Y]] as const)('show the axes in the usual directions with %s up', (_, up) => {
    const look: Look = { position: [3, 4, 5], target: [0, 0, 0] }
    const towards = (side: 'top' | 'front' | 'side', point: Vec3) => {
      const camera = perspectiveCamera(viewOf(seenFrom(look, side, up), up), SIZE)
      const at = camera.project(point)!
      return [Math.round(at.x - 400), Math.round(250 - at.y)].map(Math.sign)
    }
    expect(distance(seenFrom(look, 'top', up).position, look.target)).toBeCloseTo(Math.sqrt(50), 6)
    expect(towards('front', [1, 0, 0])).toEqual([1, 0])
    expect(towards('front', up)).toEqual([0, 1])
    expect(towards('side', up)).toEqual([0, 1])
    expect(towards('top', [1, 0, 0])).toEqual([1, 0])
    if (up === Z) {
      expect(towards('top', [0, 1, 0])).toEqual([0, 1])
      expect(towards('side', [0, 1, 0])).toEqual([1, 0])
    } else expect(towards('top', [0, 0, 1])).toEqual([0, -1])
  })

  it.each([[800, 500], [300, 900]])('fits a ball into %d x %d pixels', (width, height) => {
    const look = fittedTo({ position: [9, 5, 4], target: [1, 1, 1] }, [3, -2, 7], 2.5, 45, width / height)
    expect(look.target).toEqual([3, -2, 7])
    const camera = perspectiveCamera(viewOf(look), { width, height })
    const random = seededRandom(4)
    let [least, most] = [Infinity, -Infinity]
    for (let index = 0; index < 4000; index++) {
      const way = randomVec<Vec3>(random, 3, 1)
      const { x, y } = camera.project(add(look.target, scale(way, 2.5 / distance(way, [0, 0, 0]))))!
      const [at, size] = width < height ? [x, width] : [y, height]
      expect(x > -0.01 && x < width + 0.01 && y > -0.01 && y < height + 0.01).toBe(true)
      ;[least, most] = [Math.min(least, at / size), Math.max(most, at / size)]
    }
    // It nearly touches both sides of the shorter direction
    expect(least).toBeLessThan(0.02)
    expect(most).toBeGreaterThan(0.98)
  })
})
