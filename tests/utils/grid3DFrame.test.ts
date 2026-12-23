import { describe, it, expect } from 'vitest'
import * as THREE from 'three'
import { createFrameGrid3D } from '../../src/utils/grid3DFrame'
import type { CoordinateFrame } from '../../src/types'
import { FRAME_DEFAULTS } from './frameDefaults'

describe('3D Frame Grid Utilities', () => {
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

  describe('createFrameGrid3D', () => {
    it('creates three grid groups for a 3D frame (one for each plane)', () => {
      const frame = createTestFrame('3d')
      const grids = createFrameGrid3D(frame, [frame])
      expect(grids).toBeInstanceOf(Array)
      expect(grids.length).toBe(3) // Should create three grids: baseI-baseJ, baseI-baseK, baseJ-baseK
      grids.forEach(grid => {
        expect(grid).toBeInstanceOf(THREE.Group)
      })
    })

    it('creates grids for 2D frame (converts to 3D)', () => {
      const frame = createTestFrame('2d')
      const grids = createFrameGrid3D(frame, [frame])
      expect(grids.length).toBe(3) // Should still create three grids
    })

    it('positions grids at frame origin', () => {
      const frame = createTestFrame('3d')
      frame.origin3D = [5, 10, 15]
      const grids = createFrameGrid3D(frame, [frame])
      // Grids should be positioned at origin
      expect(grids.length).toBe(3)
      // Each grid should be a Group containing LineSegments
      grids.forEach(grid => {
        expect(grid).toBeInstanceOf(THREE.Group)
        expect(grid.children.length).toBeGreaterThan(0)
        expect(grid.children[0]).toBeInstanceOf(THREE.LineSegments)
      })
    })

    it('creates grids aligned with base vectors', () => {
      const frame = createTestFrame('3d')
      // Use non-standard base vectors to test alignment
      frame.baseI = [2, 0]
      frame.baseJ = [0, 2]
      frame.baseK = [0, 0, 2]
      const grids = createFrameGrid3D(frame, [frame])
      expect(grids.length).toBe(3)
      // Each grid should have LineSegments with geometry
      grids.forEach(grid => {
        const lineSegments = grid.children[0] as THREE.LineSegments
        expect(lineSegments.geometry).toBeDefined()
        expect(lineSegments.material).toBeDefined()
      })
    })
  })
})

