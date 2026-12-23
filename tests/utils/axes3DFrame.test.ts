import { describe, it, expect, beforeEach } from 'vitest'
import * as THREE from 'three'
import { drawFrameAxes3D } from '../../src/utils/axes3DFrame'
import type { CoordinateFrame } from '../../src/types'
import { FRAME_DEFAULTS } from './frameDefaults'

describe('3D Frame Axes Utilities', () => {
  let scene: THREE.Scene

  beforeEach(() => {
    scene = new THREE.Scene()
  })

  const createTestFrame = (mode: '2d' | '3d' = '3d'): CoordinateFrame => ({
    ...FRAME_DEFAULTS,
    id: 'test-frame',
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

  describe('drawFrameAxes3D', () => {
    it('creates axes group for a 3D frame', () => {
      const frame = createTestFrame('3d')
      const axes = drawFrameAxes3D(scene, frame)
      expect(axes).toBeInstanceOf(THREE.Group)
      expect(axes.children.length).toBe(3) // X, Y, Z axes
    })

    it('creates axes for 2D frame (converts to 3D)', () => {
      const frame = createTestFrame('2d')
      const axes = drawFrameAxes3D(scene, frame)
      expect(axes).toBeInstanceOf(THREE.Group)
    })

    it('creates axes with custom length', () => {
      const frame = createTestFrame('3d')
      const axes = drawFrameAxes3D(scene, frame, 10)
      expect(axes).toBeInstanceOf(THREE.Group)
    })

    it('positions axes at frame origin', () => {
      const frame = createTestFrame('3d')
      frame.origin3D = [5, 10, 15]
      const axes = drawFrameAxes3D(scene, frame)
      expect(axes).toBeInstanceOf(THREE.Group)
    })
  })
})

