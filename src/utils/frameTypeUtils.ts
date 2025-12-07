import type { CoordinateFrame, FrameType } from '../types'

/**
 * Infer frame type from existing frame properties (for backward compatibility)
 * @param frame The frame to infer type for
 * @param allFrames All frames in the workspace (to check parent)
 * @returns The inferred frame type
 */
export function inferFrameType(frame: CoordinateFrame, allFrames: CoordinateFrame[] = []): FrameType {
  // If frame already has frameType, use it
  if (frame.frameType) {
    return frame.frameType
  }

  // Infer from mode and parent
  const parentFrame = frame.parentFrameId 
    ? allFrames.find(f => f.id === frame.parentFrameId)
    : null

  // If parent is a 3D viewport frame or 3D frame, this is a 3D frame
  if (parentFrame) {
    const parentType = inferFrameType(parentFrame, allFrames)
    if (parentType === '3d-viewport' || parentType === '3d') {
      return '3d'
    }
  }

  // If mode is 3D and no parent (or parent is 2D), this is a 3D viewport frame
  if (frame.mode === '3d' && (!parentFrame || parentFrame.mode === '2d')) {
    return '3d-viewport'
  }

  // Otherwise, it's a 2D frame
  return '2d'
}

/**
 * Get frame type, inferring if necessary
 * @param frame The frame
 * @param allFrames All frames in the workspace
 * @returns The frame type
 */
export function getFrameType(frame: CoordinateFrame, allFrames: CoordinateFrame[] = []): FrameType {
  return frame.frameType || inferFrameType(frame, allFrames)
}

/**
 * Determine frame type during creation based on context
 * @param is3DMode Whether we're in 3D mode
 * @param parentFrameId ID of parent frame (null for root)
 * @param allFrames All frames in the workspace
 * @returns The frame type to assign
 */
export function determineFrameTypeForCreation(
  is3DMode: boolean,
  parentFrameId: string | null,
  allFrames: CoordinateFrame[] = []
): FrameType {
  // If there's a parent frame, check its type
  if (parentFrameId) {
    const parentFrame = allFrames.find(f => f.id === parentFrameId)
    if (parentFrame) {
      const parentType = getFrameType(parentFrame, allFrames)
      // If parent is 3D viewport or 3D frame, this is a 3D frame
      if (parentType === '3d-viewport' || parentType === '3d') {
        return '3d'
      }
    }
  }

  // If drawing on 2D root grid and mode is 3D, create 3D viewport frame
  if (is3DMode && !parentFrameId) {
    return '3d-viewport'
  }

  // Otherwise, create 2D frame
  return '2d'
}

