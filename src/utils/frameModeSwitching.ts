import type { CoordinateFrame, FrameType, ViewportState } from '../types'
import { point2DTo3D } from './modeCompatibility'

/**
 * Default viewport state for frames
 */
const DEFAULT_FRAME_VIEWPORT: ViewportState = {
  x: 0,
  y: 0,
  zoom: 1,
  gridStep: 1,
}

/**
 * Switch frame mode (2D ↔ 3D) with content purging
 * @param frame The frame to switch
 * @param newMode The new mode ('2d' or '3d')
 * @param allFrames All frames in workspace (for validation)
 * @returns Updated frame with new mode and purged content
 */
export function switchFrameMode(
  frame: CoordinateFrame,
  newMode: '2d' | '3d',
  allFrames: CoordinateFrame[] = []
): CoordinateFrame {
  // Validate mode switch is allowed
  if (!canSwitchMode(frame, newMode, allFrames)) {
    throw new Error(`Cannot switch frame from ${frame.mode} to ${newMode}. Invalid parent frame type.`)
  }

  // Determine new frame type based on mode and parent
  const newFrameType = determineFrameTypeForMode(newMode, frame.parentFrameId, allFrames)

  // Clear all frame content
  const clearedContent = {
    vectors: [],
    functions: [],
    parametricPlots: [],
    implicitPlots: [],
    surfacePlots: [],
    implicitSurfaces3D: [],
    determinantFills: [],
    formulas: [],
    code: '', // Clear code as well
  }

  // Update base vectors based on mode switch
  let baseI: [number, number]
  let baseJ: [number, number]
  let baseI3D: [number, number, number] | undefined
  let baseJ3D: [number, number, number] | undefined
  let baseK: [number, number, number] | undefined
  let origin3D: [number, number, number] | undefined

  if (newMode === '3d') {
    // Switching to 3D: add baseK if not present
    if (frame.baseI3D && frame.baseJ3D && frame.baseK) {
      // Use existing 3D base vectors
      baseI3D = frame.baseI3D
      baseJ3D = frame.baseJ3D
      baseK = frame.baseK
    } else {
      // Create 3D base vectors from 2D
      baseI3D = [frame.baseI[0], frame.baseI[1], 0]
      baseJ3D = [frame.baseJ[0], frame.baseJ[1], 0]
      baseK = [0, 0, 1] // Default baseK
    }
    // Keep 2D base vectors for compatibility
    baseI = frame.baseI
    baseJ = frame.baseJ
    // Set origin3D if not present
    origin3D = frame.origin3D || point2DTo3D(frame.origin, 0)
  } else {
    // Switching to 2D: remove baseK
    baseI = frame.baseI
    baseJ = frame.baseJ
    baseI3D = undefined
    baseJ3D = undefined
    baseK = undefined
    origin3D = undefined
  }

  // Reset viewport to defaults
  // When switching to 3D, always ensure camera3D is set (create new if not present)
  // When switching to 2D, remove camera3D
  const resetViewport: ViewportState = {
    ...DEFAULT_FRAME_VIEWPORT,
    mode: newMode,
    // Always set camera3D when switching to 3D, even if frame already had one
    // This ensures the viewport is properly initialized for 3D rendering
    camera3D: newMode === '3d' ? getDefaultCamera3D() : undefined,
  }

  // When switching to 3D viewport mode, clear child frames
  // (2D child frames can't exist in a 3D viewport)
  const childFrameIds = newFrameType === '3d-viewport' ? [] : frame.childFrameIds

  // Return updated frame
  return {
    ...frame,
    frameType: newFrameType,
    mode: newMode,
    baseI,
    baseJ,
    baseI3D,
    baseJ3D,
    baseK,
    origin3D,
    viewport: resetViewport,
    childFrameIds,
    ...clearedContent,
  }
}

/**
 * Check if frame can switch to new mode
 * @param frame The frame
 * @param newMode The new mode
 * @param allFrames All frames in workspace
 * @returns True if switch is allowed
 */
function canSwitchMode(
  frame: CoordinateFrame,
  newMode: '2d' | '3d',
  allFrames: CoordinateFrame[]
): boolean {
  // If switching to 2D, check if parent is 3D
  if (newMode === '2d' && frame.parentFrameId) {
    const parentFrame = allFrames.find(f => f.id === frame.parentFrameId)
    if (parentFrame) {
      // Can't switch to 2D if parent is 3D viewport or 3D frame
      const parentType = parentFrame.frameType
      if (parentType === '3d-viewport' || parentType === '3d') {
        return false
      }
    }
  }

  // Other switches are allowed
  return true
}

/**
 * Determine frame type for a given mode
 * @param mode The mode
 * @param parentFrameId Parent frame ID
 * @param allFrames All frames in workspace
 * @returns The frame type
 */
function determineFrameTypeForMode(
  mode: '2d' | '3d',
  parentFrameId: string | null,
  allFrames: CoordinateFrame[]
): FrameType {
  if (mode === '2d') {
    return '2d'
  }

  // Mode is 3D
  if (parentFrameId) {
    const parentFrame = allFrames.find(f => f.id === parentFrameId)
    if (parentFrame) {
      const parentType = parentFrame.frameType
      if (parentType === '3d-viewport' || parentType === '3d') {
        return '3d'
      }
    }
  }

  // 3D mode with no parent or 2D parent = 3D viewport
  return '3d-viewport'
}

/**
 * Get default 3D camera state
 * @returns Default camera state
 */
function getDefaultCamera3D() {
  // Use same defaults as renderer3D.ts for consistency
  return {
    position: [5, 5, 5] as [number, number, number],
    target: [0, 0, 0] as [number, number, number],
    up: [0, 1, 0] as [number, number, number],
    fov: 75, // Match renderer3D.ts default
    near: 0.1,
    far: 1000,
  }
}
