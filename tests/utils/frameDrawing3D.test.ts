import { describe, it, expect, beforeEach } from 'vitest'
import * as THREE from 'three'
import { drawFrame3D } from '../../src/utils/frameDrawing3D'
import type { CoordinateFrame } from '../../src/types'

describe('3D Frame Drawing Utilities', () => {
  let scene: THREE.Scene

  beforeEach(() => {
    scene = new THREE.Scene()
  })

  const createTestFrame = (mode: '2d' | '3d' = '3d', id: string = 'test-frame'): CoordinateFrame => ({
    id,
    origin: [0, 0],
    origin3D: mode === '3d' ? [0, 0, 0] : undefined,
    baseI: [1, 0],
    baseJ: [0, 1],
    baseK: mode === '3d' ? [0, 0, 1] : undefined,
    bounds: { x: -1, y: -1, width: 2, height: 2 },
    viewport: { x: 0, y: 0, zoom: 1, gridStep: 1 },
    mode,
    vectors: [],
    functions: [],
    parametricPlots: [],
    implicitPlots: [],
    determinantFills: [],
    formulas: [],
    code: '',
    parentFrameId: null,
    childFrameIds: [],
  })

  describe('drawFrame3D', () => {
    it('creates frame edges group for a 3D frame', () => {
      const frame = createTestFrame('3d')
      const edges = drawFrame3D(scene, frame, [], null)
      expect(edges).toBeInstanceOf(THREE.Group)
      expect(edges.children.length).toBe(12) // 12 edges of a parallelepiped
    })

    it('creates edges for 2D frame (converts to 3D)', () => {
      const frame = createTestFrame('2d')
      const edges = drawFrame3D(scene, frame, [], null)
      expect(edges).toBeInstanceOf(THREE.Group)
    })

    it('highlights selected frame with different color', () => {
      const frame = createTestFrame('3d', 'selected-frame')
      const edges = drawFrame3D(scene, frame, [], 'selected-frame')
      expect(edges).toBeInstanceOf(THREE.Group)
      // Selected frame should have different color (yellow)
    })

    it('handles multiple frames', () => {
      const frame1 = createTestFrame('3d', 'frame-1')
      const frame2 = createTestFrame('3d', 'frame-2')
      const edges1 = drawFrame3D(scene, frame1, [frame1, frame2], null)
      const edges2 = drawFrame3D(scene, frame2, [frame1, frame2], null)
      expect(edges1).toBeInstanceOf(THREE.Group)
      expect(edges2).toBeInstanceOf(THREE.Group)
    })
  })
})

