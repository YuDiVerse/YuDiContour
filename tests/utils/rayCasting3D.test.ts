import { describe, it, expect } from 'vitest'
import { createRayFromScreen, intersectRayWithParallelepiped, distanceToCamera } from '../../src/utils/rayCasting3D'
import type { CameraState, Point3D } from '../../src/types'

describe('3D Ray Casting Utilities', () => {
  const defaultCamera: CameraState = {
    position: [5, 5, 5],
    target: [0, 0, 0],
    up: [0, 1, 0],
    fov: 75,
    near: 0.1,
    far: 1000,
  }

  describe('createRayFromScreen', () => {
    it('creates a ray from screen point', () => {
      const ray = createRayFromScreen([400, 300, 0], defaultCamera, 800, 600)
      expect(ray.origin).toEqual(defaultCamera.position)
      expect(ray.direction).toHaveLength(3)
      // Direction should be normalized
      const mag = Math.sqrt(ray.direction[0] ** 2 + ray.direction[1] ** 2 + ray.direction[2] ** 2)
      expect(mag).toBeCloseTo(1, 5)
    })

    it('creates different rays for different screen points', () => {
      const ray1 = createRayFromScreen([0, 0, 0], defaultCamera, 800, 600)
      const ray2 = createRayFromScreen([800, 600, 0], defaultCamera, 800, 600)
      expect(ray1.direction).not.toEqual(ray2.direction)
    })
  })

  describe('intersectRayWithParallelepiped', () => {
    it('finds intersection with box', () => {
      const vertices: Point3D[] = [
        [-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1],
        [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]
      ]
      const rayOrigin: Point3D = [0, 0, 5]
      const rayDirection: Point3D = [0, 0, -1]
      
      const intersection = intersectRayWithParallelepiped(rayOrigin, rayDirection, vertices)
      expect(intersection).not.toBeNull()
      if (intersection) {
        expect(intersection[2]).toBeCloseTo(1, 5) // Should hit front face
      }
    })

    it('returns null when ray misses box', () => {
      const vertices: Point3D[] = [
        [-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1],
        [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]
      ]
      const rayOrigin: Point3D = [10, 10, 10]
      const rayDirection: Point3D = [1, 0, 0]
      
      const intersection = intersectRayWithParallelepiped(rayOrigin, rayDirection, vertices)
      expect(intersection).toBeNull()
    })

    it('returns null for invalid vertices', () => {
      const vertices: Point3D[] = [[0, 0, 0], [1, 1, 1]] // Not 8 vertices
      const rayOrigin: Point3D = [0, 0, 0]
      const rayDirection: Point3D = [1, 0, 0]
      
      const intersection = intersectRayWithParallelepiped(rayOrigin, rayDirection, vertices)
      expect(intersection).toBeNull()
    })
  })

  describe('distanceToCamera', () => {
    it('calculates distance from intersection to camera', () => {
      const intersection: Point3D = [1, 1, 1]
      const distance = distanceToCamera(intersection, defaultCamera)
      expect(distance).toBeGreaterThan(0)
      // Distance from [5,5,5] to [1,1,1] = sqrt(16+16+16) = sqrt(48) ≈ 6.93
      expect(distance).toBeCloseTo(Math.sqrt(48), 1)
    })

    it('returns 0 for intersection at camera position', () => {
      const intersection = defaultCamera.position
      const distance = distanceToCamera(intersection, defaultCamera)
      expect(distance).toBe(0)
    })
  })
})

