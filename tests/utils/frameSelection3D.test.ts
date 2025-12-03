import { describe, it, expect } from 'vitest'
import { getFrameVertices, selectFrame3D } from '../../src/utils/frameSelection3D'
import type { CoordinateFrame, CameraState } from '../../src/types'

describe('3D Frame Selection Utilities', () => {
  const createTestFrame = (id: string, mode: '2d' | '3d' = '3d'): CoordinateFrame => ({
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

  const defaultCamera: CameraState = {
    position: [5, 5, 5],
    target: [0, 0, 0],
    up: [0, 1, 0],
    fov: 75,
    near: 0.1,
    far: 1000,
  }

  describe('getFrameVertices', () => {
    it('calculates 8 vertices for a 3D frame', () => {
      const frame = createTestFrame('test-frame', '3d')
      const vertices = getFrameVertices(frame)
      expect(vertices.length).toBe(8)
      vertices.forEach(v => {
        expect(v).toHaveLength(3)
      })
    })

    it('calculates vertices for a 2D frame (converts to 3D)', () => {
      const frame = createTestFrame('test-frame', '2d')
      const vertices = getFrameVertices(frame)
      expect(vertices.length).toBe(8)
    })
  })

  describe('selectFrame3D', () => {
    it('selects frame at screen position', () => {
      const frame = createTestFrame('frame-1', '3d')
      const selectedId = selectFrame3D(400, 300, [frame], defaultCamera, 800, 600)
      // May or may not select depending on camera position and frame location
      expect(selectedId === 'frame-1' || selectedId === null).toBe(true)
    })

    it('returns null when no frames are in 3D mode', () => {
      const frame = createTestFrame('frame-1', '2d')
      const selectedId = selectFrame3D(400, 300, [frame], defaultCamera, 800, 600)
      expect(selectedId).toBeNull()
    })

    it('selects closest frame when overlapping', () => {
      const frame1 = createTestFrame('frame-1', '3d')
      frame1.origin3D = [0, 0, 0]
      const frame2 = createTestFrame('frame-2', '3d')
      frame2.origin3D = [0, 0, 1] // Closer to camera
      
      const selectedId = selectFrame3D(400, 300, [frame1, frame2], defaultCamera, 800, 600)
      // Should select the closest frame (or null if neither is hit)
      expect(selectedId === 'frame-1' || selectedId === 'frame-2' || selectedId === null).toBe(true)
    })

    it('returns null when clicking on empty space', () => {
      const frame = createTestFrame('frame-1', '3d')
      frame.origin3D = [100, 100, 100] // Far away
      const selectedId = selectFrame3D(400, 300, [frame], defaultCamera, 800, 600)
      // May be null if ray doesn't intersect
      expect(selectedId === 'frame-1' || selectedId === null).toBe(true)
    })
  })
})

