import type { CoordinateFrame, ViewportState, Point2D } from '../types'
import { apply, isDegenerate } from '../core/math/affine'
import { drawnRange, frameToScreen } from './frameSpace'
import { getGridColorForLevel } from './frameUtils'

/**
 * Draw the coordinate grid for a frame
 * Grid lines follow the directions of baseI and baseJ
 * Grid is drawn at integer intervals (1, 2, 3, ...) in frame coordinates
 * The base vectors themselves determine how these transform to screen space
 */
export function drawFrameGrid(
  ctx: CanvasRenderingContext2D,
  frame: CoordinateFrame,
  viewport: ViewportState,
  canvasWidth: number,
  canvasHeight: number,
  nestingLevel: number = 0,
  allFrames: CoordinateFrame[] = []
): void {
  const { baseI, baseJ } = frame

  // Check if base vectors are zero or collinear
  const baseIMagnitude = Math.sqrt(baseI[0] ** 2 + baseI[1] ** 2)
  const baseJMagnitude = Math.sqrt(baseJ[0] ** 2 + baseJ[1] ** 2)
  const areZero = baseIMagnitude < 1e-10 && baseJMagnitude < 1e-10
  const areCollinear = !areZero && isDegenerate({ origin: frame.origin, basis: [baseI, baseJ] })

  const gridColor = getGridColorForLevel(nestingLevel)
  
  // Use warning colors for degenerate cases
  if (areZero) {
    ctx.strokeStyle = '#ef4444' // red for zero vectors
    ctx.fillStyle = '#ef4444'
  } else if (areCollinear) {
    ctx.strokeStyle = '#f59e0b' // orange for collinear vectors
  } else {
    ctx.strokeStyle = gridColor
  }
  
  ctx.lineWidth = areZero ? 2 : (areCollinear ? 1 : 1) // Thicker only for zero, normal for collinear
  ctx.globalAlpha = areZero || areCollinear ? 0.9 : 0.7 // More opaque for degenerate cases
  ctx.setLineDash(areCollinear ? [5, 5] : []) // Dashed lines for collinear case

  const toScreen = frameToScreen(frame, allFrames, viewport, canvasWidth, canvasHeight)
  const transformToScreen = (point: Point2D): Point2D => apply(toScreen, point)

  // Grid spacing is 1.0 (integer intervals) in frame coordinates
  const gridStep = 1.0
  const { minU: expandedMinU, maxU: expandedMaxU, minV: expandedMinV, maxV: expandedMaxV } =
    drawnRange(frame, allFrames, viewport, canvasWidth, canvasHeight)

  // Handle degenerate cases
  if (areZero) {
    // Zero vectors: draw just a dot at the origin
    const originScreen = transformToScreen([0, 0])
    ctx.beginPath()
    ctx.arc(originScreen[0], originScreen[1], 4, 0, Math.PI * 2)
    ctx.fill()
  } else if (areCollinear) {
    // Collinear vectors: draw grid as lines along the direction of the vectors
    // All grid lines are parallel (the grid collapses to 1D)
    // Draw lines at integer intervals along u (they'll all be parallel in screen space)
    const startU = Math.floor(expandedMinU / gridStep) * gridStep
    const endU = Math.ceil(expandedMaxU / gridStep) * gridStep
    
    // Draw lines along the direction of the vectors
    // Each line is at a different u value, all parallel
    for (let u = startU; u <= endU; u += gridStep) {
      // Draw a long line in the direction of the vectors
      // Use a large range for v to ensure the line extends far
      const startScreen = transformToScreen([u, expandedMinV])
      const endScreen = transformToScreen([u, expandedMaxV])
      
      ctx.beginPath()
      ctx.moveTo(Math.round(startScreen[0]) + 0.5, Math.round(startScreen[1]) + 0.5)
      ctx.lineTo(Math.round(endScreen[0]) + 0.5, Math.round(endScreen[1]) + 0.5)
      ctx.stroke()
    }
  } else {
    // Normal case: draw full grid
    // Draw grid lines parallel to baseI (constant u, varying v)
    // These lines follow the direction of baseJ
    const startU = Math.floor(expandedMinU / gridStep) * gridStep
    const endU = Math.ceil(expandedMaxU / gridStep) * gridStep
    for (let u = startU; u <= endU; u += gridStep) {
      const startScreen = transformToScreen([u, expandedMinV])
      const endScreen = transformToScreen([u, expandedMaxV])
      
      ctx.beginPath()
      ctx.moveTo(Math.round(startScreen[0]) + 0.5, Math.round(startScreen[1]) + 0.5)
      ctx.lineTo(Math.round(endScreen[0]) + 0.5, Math.round(endScreen[1]) + 0.5)
      ctx.stroke()
    }

    // Draw grid lines parallel to baseJ (constant v, varying u)
    // These lines follow the direction of baseI
    const startV = Math.floor(expandedMinV / gridStep) * gridStep
    const endV = Math.ceil(expandedMaxV / gridStep) * gridStep
    for (let v = startV; v <= endV; v += gridStep) {
      const startScreen = transformToScreen([expandedMinU, v])
      const endScreen = transformToScreen([expandedMaxU, v])
      
      ctx.beginPath()
      ctx.moveTo(Math.round(startScreen[0]) + 0.5, Math.round(startScreen[1]) + 0.5)
      ctx.lineTo(Math.round(endScreen[0]) + 0.5, Math.round(endScreen[1]) + 0.5)
      ctx.stroke()
    }
  }

  ctx.globalAlpha = 1.0
}

