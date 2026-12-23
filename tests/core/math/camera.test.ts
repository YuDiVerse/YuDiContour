import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { apply } from '../../../src/core/math/affine'
import { boardToScreen, perspectiveCamera, type PerspectiveView } from '../../../src/core/math/camera'
import { distance, dot, length, subtract, type Vec3 } from '../../../src/core/math/vec'
import { between, randomVec, seededRandom, unit } from './helpers'

function threeCamera(view: PerspectiveView, width: number, height: number) {
  const camera = new THREE.PerspectiveCamera(view.fov, width / height, view.near, view.far)
  camera.up.set(...(view.up ?? [0, 0, 1]))
  camera.position.set(...view.position)
  camera.lookAt(...view.target)
  camera.updateMatrixWorld()
  camera.updateProjectionMatrix()
  return camera
}

function threeProject(camera: THREE.Camera, point: Vec3, width: number, height: number) {
  const { x, y, z } = new THREE.Vector3(...point).project(camera)
  return { x: ((x + 1) / 2) * width, y: ((1 - y) / 2) * height, depth: z }
}

const randomView = (random: () => number, index: number): PerspectiveView => ({
  position: randomVec(random, 3, 20),
  target: randomVec(random, 3, 5),
  // Every third camera has z up from the default, the others any direction
  up: index % 3 === 0 ? undefined : unit(randomVec<Vec3>(random, 3, 1)),
  fov: between(random, 20, 100),
  near: 0.1,
  far: 1000,
})

describe('board to screen', () => {
  it('puts the centre in the middle and y upwards', () => {
    const transform = boardToScreen({ x: 3, y: -1, zoom: 50 }, { width: 800, height: 600 })
    expect(apply(transform, [3, -1])).toEqual([400, 300])
    expect(apply(transform, [4, 1])).toEqual([450, 200])
  })
})

describe('perspective camera', () => {
  it('agrees with Three.js to 1e-6 pixels for 100 random cameras', () => {
    const random = seededRandom(10)
    let worst = 0
    let seen = 0
    for (let index = 0; index < 100; index++) {
      const view = randomView(random, index)
      const [width, height] = [between(random, 300, 2000), between(random, 300, 1200)]
      const camera = perspectiveCamera(view, { width, height })
      const other = threeCamera(view, width, height)
      for (let k = 0; k < 20; k++) {
        // A pixel on the screen and a depth, so that every point is one that a user can see
        const point = new THREE.Vector3(between(random, -1, 1), between(random, -1, 1), between(random, 0.5, 0.999)).unproject(other).toArray() as Vec3
        const expected = threeProject(other, point, width, height)
        const actual = camera.project(point)!
        worst = Math.max(worst, Math.abs(actual.x - expected.x), Math.abs(actual.y - expected.y))
        expect(actual.depth).toBeCloseTo(expected.depth, 9)
        seen++
      }
    }
    expect(seen).toBe(2000)
    expect(worst).toBeLessThan(1e-6)
  })

  it('agrees with Three.js when it looks straight down', () => {
    const view: PerspectiveView = { position: [1, 2, 10], target: [1, 2, 0], fov: 50, near: 0.1, far: 100 }
    const expected = threeProject(threeCamera(view, 800, 600), [2, 3, 1], 800, 600)
    const actual = perspectiveCamera(view, { width: 800, height: 600 }).project([2, 3, 1])!
    expect(actual.x).toBeCloseTo(expected.x, 6)
    expect(actual.y).toBeCloseTo(expected.y, 6)
  })

  it('shows z upwards by default, and the target in the middle', () => {
    const camera = perspectiveCamera({ position: [5, -5, 5], target: [0, 0, 0], fov: 60, near: 0.1, far: 100 }, { width: 800, height: 600 })
    const middle = camera.project([0, 0, 0])!
    const above = camera.project([0, 0, 1])!
    expect(middle.x).toBeCloseTo(400, 9)
    expect(middle.y).toBeCloseTo(300, 9)
    expect(above.x).toBeCloseTo(400, 9)
    expect(above.y).toBeLessThan(299)
  })

  it('comes back from the screen, and the ray goes through the point', () => {
    const random = seededRandom(11)
    for (let index = 0; index < 100; index++) {
      const view = randomView(random, index)
      const camera = perspectiveCamera(view, { width: 1280, height: 800 })
      const shown = { x: between(random, 0, 1280), y: between(random, 0, 800), depth: between(random, 0, 0.99) }
      const point = camera.unproject(shown)
      const again = camera.project(point)!
      expect(Math.hypot(again.x - shown.x, again.y - shown.y)).toBeLessThan(1e-6)
      const ray = camera.ray(shown.x, shown.y)
      expect(length(ray.direction)).toBeCloseTo(1, 12)
      const away = distance(point, view.position)
      expect(dot(ray.direction, subtract(point, view.position)) / away).toBeCloseTo(1, 12)
    }
  })

  it('has no place on the screen for a point behind the camera', () => {
    const camera = perspectiveCamera({ position: [0, -5, 0], target: [0, 0, 0], fov: 60, near: 0.1, far: 100 }, { width: 800, height: 600 })
    expect(camera.project([0, -6, 0])).toBeNull()
    expect(camera.project([1, -5, 0])).toBeNull()
  })
})
