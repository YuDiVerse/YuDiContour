import type { CoordinateFrame, ViewportState, Point2D, Vector } from '../types'
import { isPoint3D } from '../types'
import { drawArrow } from '../utils/arrows'
import {
  frameToScreen,
  nestedFrameToScreen,
} from './frameTransforms'

/**
 * Draw vectors defined in a frame
 * Vectors are drawn in frame coordinates and transformed to screen coordinates
 * Supports both 2D and 3D vectors (3D vectors are projected to 2D for now)
 */
export function drawFrameVectors(
  ctx: CanvasRenderingContext2D,
  frame: CoordinateFrame,
  viewport: ViewportState,
  canvasWidth: number,
  canvasHeight: number,
  allFrames: CoordinateFrame[] = []
): void {
  if (!frame.vectors || frame.vectors.length === 0) {
    return
  }

  // Transform function for converting frame coordinates to screen coordinates
  const transformToScreen = frame.parentFrameId
    ? (point: Point2D): Point2D => nestedFrameToScreen(point, frame, allFrames, viewport, canvasWidth, canvasHeight)
    : (point: Point2D): Point2D => frameToScreen(point, frame, viewport, canvasWidth, canvasHeight)

  // Draw each vector as an arrow
  frame.vectors.forEach((vector: Vector) => {
    // Convert 3D vectors to 2D for rendering (project to z=0 plane)
    const start2D: Point2D = isPoint3D(vector.start) ? [vector.start[0], vector.start[1]] : vector.start
    const end2D: Point2D = isPoint3D(vector.end) ? [vector.end[0], vector.end[1]] : vector.end
    
    const startScreen = transformToScreen(start2D)
    const endScreen = transformToScreen(end2D)
    
    // Calculate vector magnitude for arrow size scaling (optional)
    const dx = end2D[0] - start2D[0]
    const dy = end2D[1] - start2D[1]
    const magnitude = Math.sqrt(dx * dx + dy * dy)
    
    // Scale arrowhead size based on vector magnitude (min 6px, max 12px)
    // For very small vectors, use fixed size; for larger vectors, scale proportionally
    const baseArrowSize = 8
    const arrowSize = magnitude < 0.1 
      ? baseArrowSize 
      : Math.min(12, Math.max(6, baseArrowSize * (1 + magnitude * 0.1)))
    
    drawArrow(ctx, startScreen, endScreen, vector.color, 2, arrowSize)
  })
}

