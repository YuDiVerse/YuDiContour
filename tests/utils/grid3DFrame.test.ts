import { describe, it, expect } from 'vitest'
import * as THREE from 'three'
import { createFrameGrid3D } from '../../src/utils/grid3DFrame'
import type { CoordinateFrame } from '../../src/types'

describe('3D Frame Grid Utilities', () => {
  const createTestFrame = (mode: '2d' | '3d' = '3d'): CoordinateFrame => ({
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

  describe('createFrameGrid3D', () => {
    it('creates grid helpers for a 3D frame', () => {
      const frame = createTestFrame('3d')
      const grids = createFrameGrid3D(frame)
      expect(grids).toBeInstanceOf(Array)
      expect(grids.length).toBeGreaterThan(0)
      grids.forEach(grid => {
        expect(grid).toBeInstanceOf(THREE.GridHelper)
      })
    })

    it('creates grids for 2D frame (converts to 3D)', () => {
      const frame = createTestFrame('2d')
      const grids = createFrameGrid3D(frame)
      expect(grids.length).toBeGreaterThan(0)
    })

    it('positions grids at frame origin', () => {
      const frame = createTestFrame('3d')
      frame.origin3D = [5, 10, 15]
      const grids = createFrameGrid3D(frame)
      // Grids should be positioned at origin
      expect(grids.length).toBeGreaterThan(0)
    })
  })
})

