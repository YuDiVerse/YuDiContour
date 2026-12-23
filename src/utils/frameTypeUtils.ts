import type { CoordinateFrame, FrameType } from '../types'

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
      const parentType = parentFrame.frameType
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

