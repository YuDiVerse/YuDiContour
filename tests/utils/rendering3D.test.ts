import { describe, it, expect } from 'vitest'
import * as THREE from 'three'
import {
  createArrow3D,
  createLine3D,
  createSurface3D,
  createPoint3D,
  createPoints3D,
  createText3D,
  updateObject3DPosition,
  updateObject3DColor,
  createMaterial3D,
  createLineMaterial3D,
} from '../../src/utils/rendering3D'
import type { Point3D } from '../../src/types'

describe('3D Rendering Utilities', () => {
  describe('createArrow3D', () => {
    it('creates a 3D arrow', () => {
      const arrow = createArrow3D([0, 0, 0], [1, 0, 0])
      expect(arrow).toBeInstanceOf(THREE.Group)
      expect(arrow.children).toHaveLength(2) // shaft + head
    })

    it('creates arrow with correct start and end points', () => {
      const start: Point3D = [0, 0, 0]
      const end: Point3D = [5, 0, 0]
      const arrow = createArrow3D(start, end)
      expect(arrow.position.x).toBe(0)
      expect(arrow.position.y).toBe(0)
      expect(arrow.position.z).toBe(0)
    })

    it('creates arrow with custom color', () => {
      const arrow = createArrow3D([0, 0, 0], [1, 0, 0], 0xff0000)
      expect(arrow).toBeDefined()
    })

    it('handles zero-length vector', () => {
      const arrow = createArrow3D([0, 0, 0], [0, 0, 0])
      expect(arrow).toBeInstanceOf(THREE.Group)
      expect(arrow.children).toHaveLength(0)
    })
  })

  describe('createLine3D', () => {
    it('creates a 3D line from points', () => {
      const points: Point3D[] = [[0, 0, 0], [1, 1, 1], [2, 2, 2]]
      const line = createLine3D(points)
      expect(line).toBeInstanceOf(THREE.Line)
    })

    it('throws error for empty points array', () => {
      expect(() => createLine3D([])).toThrow('points array cannot be empty')
    })

    it('creates line with custom color', () => {
      const points: Point3D[] = [[0, 0, 0], [1, 0, 0]]
      const line = createLine3D(points, 0xff0000)
      expect(line).toBeDefined()
    })
  })

  describe('createSurface3D', () => {
    it('creates a 3D surface mesh', () => {
      const vertices: Point3D[][] = [
        [[0, 0, 0], [1, 0, 0]],
        [[0, 1, 0], [1, 1, 0]],
      ]
      const surface = createSurface3D(vertices)
      expect(surface).toBeInstanceOf(THREE.Mesh)
    })

    it('throws error for empty vertices array', () => {
      expect(() => createSurface3D([])).toThrow('vertices array cannot be empty')
    })

    it('creates surface with custom color and opacity', () => {
      const vertices: Point3D[][] = [
        [[0, 0, 0], [1, 0, 0]],
        [[0, 1, 0], [1, 1, 0]],
      ]
      const surface = createSurface3D(vertices, 0x00ff00, 0.5)
      expect(surface).toBeInstanceOf(THREE.Mesh)
      expect((surface.material as THREE.MeshStandardMaterial).opacity).toBe(0.5)
    })
  })

  describe('createPoint3D', () => {
    it('creates a 3D point', () => {
      const point = createPoint3D([1, 2, 3])
      expect(point).toBeInstanceOf(THREE.Points)
    })

    it('creates point with custom color and size', () => {
      const point = createPoint3D([0, 0, 0], 0xff0000, 0.5)
      expect(point).toBeDefined()
    })
  })

  describe('createPoints3D', () => {
    it('creates multiple 3D points', () => {
      const positions: Point3D[] = [[0, 0, 0], [1, 1, 1], [2, 2, 2]]
      const points = createPoints3D(positions)
      expect(points).toBeInstanceOf(THREE.Points)
    })

    it('throws error for empty positions array', () => {
      expect(() => createPoints3D([])).toThrow('positions array cannot be empty')
    })
  })

  describe('createText3D', () => {
    it.skip('creates a 3D text sprite', () => {
      // Skip: Canvas 2D context not available in jsdom test environment
      const text = createText3D('Hello', [0, 0, 0])
      expect(text).toBeInstanceOf(THREE.Sprite)
    })

    it.skip('creates text with custom color and size', () => {
      // Skip: Canvas 2D context not available in jsdom test environment
      const text = createText3D('Test', [1, 1, 1], 0xff0000, 48)
      expect(text).toBeDefined()
    })
  })

  describe('updateObject3DPosition', () => {
    it('updates object position', () => {
      const mesh = new THREE.Mesh()
      updateObject3DPosition(mesh, [10, 20, 30])
      expect(mesh.position.x).toBe(10)
      expect(mesh.position.y).toBe(20)
      expect(mesh.position.z).toBe(30)
    })
  })

  describe('updateObject3DColor', () => {
    it('updates mesh color', () => {
      const material = new THREE.MeshStandardMaterial({ color: 0xffffff })
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(), material)
      updateObject3DColor(mesh, 0xff0000)
      expect((material.color as THREE.Color).getHex()).toBe(0xff0000)
    })

    it('updates line color', () => {
      const material = new THREE.LineBasicMaterial({ color: 0xffffff })
      const line = new THREE.Line(new THREE.BufferGeometry(), material)
      updateObject3DColor(line, 0x00ff00)
      expect((material.color as THREE.Color).getHex()).toBe(0x00ff00)
    })
  })

  describe('createMaterial3D', () => {
    it('creates a standard material', () => {
      const material = createMaterial3D()
      expect(material).toBeInstanceOf(THREE.MeshStandardMaterial)
    })

    it('creates material with custom color and opacity', () => {
      const material = createMaterial3D(0xff0000, 0.5)
      expect((material.color as THREE.Color).getHex()).toBe(0xff0000)
      expect(material.opacity).toBe(0.5)
      expect(material.transparent).toBe(true)
    })

    it('creates wireframe material', () => {
      const material = createMaterial3D(0xffffff, 1, true)
      expect(material.wireframe).toBe(true)
    })
  })

  describe('createLineMaterial3D', () => {
    it('creates a line material', () => {
      const material = createLineMaterial3D()
      expect(material).toBeInstanceOf(THREE.LineBasicMaterial)
    })

    it('creates material with custom color', () => {
      const material = createLineMaterial3D(0xff0000)
      expect((material.color as THREE.Color).getHex()).toBe(0xff0000)
    })
  })
})

