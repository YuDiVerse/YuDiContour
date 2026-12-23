import type { CoordinateFrame, ViewportState } from '../types'
import { drawArrow } from '../utils/arrows'
import { apply } from '../core/math/affine'
import { frameCorners, frameToScreen } from './frameSpace'
import { getBackgroundColorForLevel } from './frameUtils'
import { drawFrameGrid } from './gridDrawing'
import { drawFrameAxes } from './axesDrawing'
import { drawFrameVectors } from './vectorDrawing'
import { drawFrameFunctions } from './functionDrawing'
import { drawFrameParametricPlots } from './parametricDrawing'
import { drawFrameImplicitPlots } from './implicitDrawing'
import { drawFrameDeterminantFills } from './determinantDrawing'
import { drawFrameFormulas } from './formulaDrawing'

/**
 * Draw a coordinate frame on the canvas
 * This function is called from the Canvas component's draw function
 */
export function drawCoordinateFrame(
  ctx: CanvasRenderingContext2D,
  frame: CoordinateFrame,
  viewport: ViewportState,
  canvasWidth: number,
  canvasHeight: number,
  allFrames: CoordinateFrame[],
  selectedFrameId: string | null = null,
  nestingLevel: number = 0
) {
  // 3D frames are drawn in the 3D scene and not on this canvas
  if (frame.frameType === '3d') return

  const isSelected = frame.id === selectedFrameId
  const cornersScreen = frameCorners(frame, allFrames, viewport, canvasWidth, canvasHeight)

  // Skip frame background and border if maximized (we want to show content only)
  if (!frame.isMaximized) {
    // Draw frame background with semi-transparent color
    ctx.fillStyle = getBackgroundColorForLevel(nestingLevel)
    ctx.beginPath()
    ctx.moveTo(Math.round(cornersScreen[0][0]) + 0.5, Math.round(cornersScreen[0][1]) + 0.5)
    for (let i = 1; i < cornersScreen.length; i++) {
      ctx.lineTo(Math.round(cornersScreen[i][0]) + 0.5, Math.round(cornersScreen[i][1]) + 0.5)
    }
    ctx.closePath()
    ctx.fill()

    // Draw frame border with different style if selected
    ctx.strokeStyle = isSelected ? '#3b82f6' : '#60a5fa'
    ctx.lineWidth = isSelected ? 3 : 2
    ctx.setLineDash([])
    ctx.beginPath()
    ctx.moveTo(Math.round(cornersScreen[0][0]) + 0.5, Math.round(cornersScreen[0][1]) + 0.5)
    for (let i = 1; i < cornersScreen.length; i++) {
      ctx.lineTo(Math.round(cornersScreen[i][0]) + 0.5, Math.round(cornersScreen[i][1]) + 0.5)
    }
    ctx.closePath()
    ctx.stroke()
  }

  // Draw frame grid, axes, and base vectors - all clipped to frame bounds
  ctx.save()
  
  // Clip drawing to frame bounds (parallelogram for nested frames with non-standard base vectors)
  // Skip clipping if maximized (we want to show content across the full canvas)
  if (!frame.isMaximized) {
    ctx.beginPath()
    ctx.moveTo(Math.round(cornersScreen[0][0]) + 0.5, Math.round(cornersScreen[0][1]) + 0.5)
    for (let i = 1; i < cornersScreen.length; i++) {
      ctx.lineTo(Math.round(cornersScreen[i][0]) + 0.5, Math.round(cornersScreen[i][1]) + 0.5)
    }
    ctx.closePath()
    ctx.clip()
  }
  
  // For 3D viewport frames, skip 2D content drawing (Canvas3D will handle 3D rendering)
  // 3D frames (child frames) are already skipped above
  // Only draw 2D content for 2D frames
  if (frame.frameType !== '3d-viewport') {
    // Draw grid within clipped region
    drawFrameGrid(ctx, frame, viewport, canvasWidth, canvasHeight, nestingLevel, allFrames)
    
    // Draw frame axes with labels
    drawFrameAxes(ctx, frame, viewport, canvasWidth, canvasHeight, allFrames)
    
    // Draw base vectors within clipped region
    const toScreen = frameToScreen(frame, allFrames, viewport, canvasWidth, canvasHeight)
    const originScreen = apply(toScreen, [0, 0])
    const baseIEndScreen = apply(toScreen, [1, 0])
    const baseJEndScreen = apply(toScreen, [0, 1])

    drawArrow(ctx, originScreen, baseIEndScreen, '#f97316', 3.5, 8) // Orange to match X-axis labels, thicker for base vectors
    drawArrow(ctx, originScreen, baseJEndScreen, '#10b981', 3.5, 8) // Green to match Y-axis labels, thicker for base vectors
    
    // Draw determinant fills first (behind vectors and plots)
    drawFrameDeterminantFills(ctx, frame, viewport, canvasWidth, canvasHeight, allFrames)
    
    // Draw vectors within clipped region
    drawFrameVectors(ctx, frame, viewport, canvasWidth, canvasHeight, allFrames)
    
    // Draw function plots within clipped region
    drawFrameFunctions(ctx, frame, viewport, canvasWidth, canvasHeight, allFrames)
    drawFrameParametricPlots(ctx, frame, viewport, canvasWidth, canvasHeight, allFrames)
    drawFrameImplicitPlots(ctx, frame, viewport, canvasWidth, canvasHeight, allFrames)
    
    // Draw formula labels within clipped region (includes matrices rendered via draw_matrix)
    drawFrameFormulas(ctx, frame, viewport, canvasWidth, canvasHeight, allFrames)
  }
  
  // Recursively draw child frames
  // Skip 3D frames - they're rendered in the 3D scene, not on the 2D canvas
  frame.childFrameIds.forEach(childId => {
    const childFrame = allFrames.find(f => f.id === childId)
    if (childFrame && childFrame.frameType !== '3d') {
      drawCoordinateFrame(ctx, childFrame, viewport, canvasWidth, canvasHeight, allFrames, selectedFrameId, nestingLevel + 1)
    }
  })
  
  ctx.restore()
}
