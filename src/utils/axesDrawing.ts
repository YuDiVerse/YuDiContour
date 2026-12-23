import type { CoordinateFrame, ViewportState, Point2D } from '../types'
import { apply } from '../core/math/affine'
import { drawnRange, frameToScreen, pixelsPerUnit } from './frameSpace'

/**
 * Draw axes for a frame with labels
 * Axes are drawn in frame coordinates at the frame's origin
 */
export function drawFrameAxes(
  ctx: CanvasRenderingContext2D,
  frame: CoordinateFrame,
  viewport: ViewportState,
  canvasWidth: number,
  canvasHeight: number,
  allFrames: CoordinateFrame[] = []
): void {
  const { baseI, baseJ } = frame
  
  // Check if base vectors are zero - skip labels for zero vectors individually
  const baseIMag = Math.sqrt(baseI[0] ** 2 + baseI[1] ** 2)
  const baseJMag = Math.sqrt(baseJ[0] ** 2 + baseJ[1] ** 2)
  const baseIIsZero = baseIMag < 1e-10
  const baseJIsZero = baseJMag < 1e-10
  const areZero = baseIIsZero && baseJIsZero

  // Grid spacing is 1.0 (integer intervals) in frame coordinates, matching the grid
  const gridStep = 1.0

  const toScreen = frameToScreen(frame, allFrames, viewport, canvasWidth, canvasHeight)
  const transformToScreen = (point: Point2D): Point2D => apply(toScreen, point)

  const { minU: expandedMinU, maxU: expandedMaxU, minV: expandedMinV, maxV: expandedMaxV } =
    drawnRange(frame, allFrames, viewport, canvasWidth, canvasHeight)

  const originScreenAxes = transformToScreen([0, 0])
  const iAxisEndScreen = transformToScreen([1, 0])
  const jAxisEndScreen = transformToScreen([0, 1])
  
  // Calculate axis directions in screen space
  const baseIDirX = iAxisEndScreen[0] - originScreenAxes[0]
  const baseIDirY = iAxisEndScreen[1] - originScreenAxes[1]
  const baseJDirX = jAxisEndScreen[0] - originScreenAxes[0]
  const baseJDirY = jAxisEndScreen[1] - originScreenAxes[1]
  
  // Calculate axis endpoints using the expanded visible range
  // Transform the expanded range corners to screen coordinates to find where axes should extend
  const expandedCorners: Point2D[] = [
    transformToScreen([expandedMinU, expandedMinV]), // bottom-left
    transformToScreen([expandedMaxU, expandedMinV]), // bottom-right
    transformToScreen([expandedMaxU, expandedMaxV]), // top-right
    transformToScreen([expandedMinU, expandedMaxV]), // top-left
  ]
  
  // Find the bounding box of the expanded visible area in screen coordinates
  let minScreenX = Infinity
  let maxScreenX = -Infinity
  let minScreenY = Infinity
  let maxScreenY = -Infinity
  
  for (const corner of expandedCorners) {
    minScreenX = Math.min(minScreenX, corner[0])
    maxScreenX = Math.max(maxScreenX, corner[0])
    minScreenY = Math.min(minScreenY, corner[1])
    maxScreenY = Math.max(maxScreenY, corner[1])
  }
  
  // Extend the bounding box slightly to ensure axes are fully visible
  const axisPadding = 50
  minScreenX -= axisPadding
  maxScreenX += axisPadding
  minScreenY -= axisPadding
  maxScreenY += axisPadding
  
  // Calculate X-axis (baseI direction) endpoints
  // The X-axis is the line through origin in the direction of baseI
  let xAxisStartScreen = originScreenAxes
  let xAxisEndScreen = originScreenAxes
  
  const baseIMagnitude = Math.sqrt(baseIDirX * baseIDirX + baseIDirY * baseIDirY)
  if (baseIMagnitude > 1e-10) {
    // Normalize baseI direction
    const baseINormX = baseIDirX / baseIMagnitude
    const baseINormY = baseIDirY / baseIMagnitude
    
    // Find intersections with the expanded bounding box
    // Test intersections with left, right, top, and bottom edges
    const intersections: Point2D[] = []
    
    // Left edge: x = minScreenX
    if (Math.abs(baseINormX) > 1e-10) {
      const t = (minScreenX - originScreenAxes[0]) / baseINormX
      const y = originScreenAxes[1] + t * baseINormY
      if (y >= minScreenY && y <= maxScreenY) {
        intersections.push([minScreenX, y])
      }
    }
    
    // Right edge: x = maxScreenX
    if (Math.abs(baseINormX) > 1e-10) {
      const t = (maxScreenX - originScreenAxes[0]) / baseINormX
      const y = originScreenAxes[1] + t * baseINormY
      if (y >= minScreenY && y <= maxScreenY) {
        intersections.push([maxScreenX, y])
      }
    }
    
    // Top edge: y = minScreenY
    if (Math.abs(baseINormY) > 1e-10) {
      const t = (minScreenY - originScreenAxes[1]) / baseINormY
      const x = originScreenAxes[0] + t * baseINormX
      if (x >= minScreenX && x <= maxScreenX) {
        intersections.push([x, minScreenY])
      }
    }
    
    // Bottom edge: y = maxScreenY
    if (Math.abs(baseINormY) > 1e-10) {
      const t = (maxScreenY - originScreenAxes[1]) / baseINormY
      const x = originScreenAxes[0] + t * baseINormX
      if (x >= minScreenX && x <= maxScreenX) {
        intersections.push([x, maxScreenY])
      }
    }
    
    // Find the two points furthest from origin (start and end)
    if (intersections.length >= 2) {
      // Sort by distance from origin
      intersections.sort((a, b) => {
        const distA = Math.hypot(a[0] - originScreenAxes[0], a[1] - originScreenAxes[1])
        const distB = Math.hypot(b[0] - originScreenAxes[0], b[1] - originScreenAxes[1])
        return distA - distB
      })
      xAxisStartScreen = intersections[0]
      xAxisEndScreen = intersections[intersections.length - 1]
    } else if (intersections.length === 1) {
      // Only one intersection, extend in both directions
      const dirX = intersections[0][0] - originScreenAxes[0]
      const dirY = intersections[0][1] - originScreenAxes[1]
      const dist = Math.hypot(dirX, dirY)
      if (dist > 1e-10) {
        const scale = 1000 // Large scale to extend beyond bounds
        xAxisStartScreen = [
          originScreenAxes[0] - (dirX / dist) * scale,
          originScreenAxes[1] - (dirY / dist) * scale
        ]
        xAxisEndScreen = [
          originScreenAxes[0] + (dirX / dist) * scale,
          originScreenAxes[1] + (dirY / dist) * scale
        ]
      }
    }
  }
  
  // Calculate Y-axis (baseJ direction) endpoints
  // The Y-axis is the line through origin in the direction of baseJ
  let yAxisStartScreen = originScreenAxes
  let yAxisEndScreen = originScreenAxes
  
  const baseJMagnitude = Math.sqrt(baseJDirX * baseJDirX + baseJDirY * baseJDirY)
  if (baseJMagnitude > 1e-10) {
    // Normalize baseJ direction
    const baseJNormX = baseJDirX / baseJMagnitude
    const baseJNormY = baseJDirY / baseJMagnitude
    
    // Find intersections with the expanded bounding box
    const intersections: Point2D[] = []
    
    // Left edge: x = minScreenX
    if (Math.abs(baseJNormX) > 1e-10) {
      const t = (minScreenX - originScreenAxes[0]) / baseJNormX
      const y = originScreenAxes[1] + t * baseJNormY
      if (y >= minScreenY && y <= maxScreenY) {
        intersections.push([minScreenX, y])
      }
    }
    
    // Right edge: x = maxScreenX
    if (Math.abs(baseJNormX) > 1e-10) {
      const t = (maxScreenX - originScreenAxes[0]) / baseJNormX
      const y = originScreenAxes[1] + t * baseJNormY
      if (y >= minScreenY && y <= maxScreenY) {
        intersections.push([maxScreenX, y])
      }
    }
    
    // Top edge: y = minScreenY
    if (Math.abs(baseJNormY) > 1e-10) {
      const t = (minScreenY - originScreenAxes[1]) / baseJNormY
      const x = originScreenAxes[0] + t * baseJNormX
      if (x >= minScreenX && x <= maxScreenX) {
        intersections.push([x, minScreenY])
      }
    }
    
    // Bottom edge: y = maxScreenY
    if (Math.abs(baseJNormY) > 1e-10) {
      const t = (maxScreenY - originScreenAxes[1]) / baseJNormY
      const x = originScreenAxes[0] + t * baseJNormX
      if (x >= minScreenX && x <= maxScreenX) {
        intersections.push([x, maxScreenY])
      }
    }
    
    // Find the two points furthest from origin (start and end)
    if (intersections.length >= 2) {
      // Sort by distance from origin
      intersections.sort((a, b) => {
        const distA = Math.hypot(a[0] - originScreenAxes[0], a[1] - originScreenAxes[1])
        const distB = Math.hypot(b[0] - originScreenAxes[0], b[1] - originScreenAxes[1])
        return distA - distB
      })
      yAxisStartScreen = intersections[0]
      yAxisEndScreen = intersections[intersections.length - 1]
    } else if (intersections.length === 1) {
      // Only one intersection, extend in both directions
      const dirX = intersections[0][0] - originScreenAxes[0]
      const dirY = intersections[0][1] - originScreenAxes[1]
      const dist = Math.hypot(dirX, dirY)
      if (dist > 1e-10) {
        const scale = 1000 // Large scale to extend beyond bounds
        yAxisStartScreen = [
          originScreenAxes[0] - (dirX / dist) * scale,
          originScreenAxes[1] - (dirY / dist) * scale
        ]
        yAxisEndScreen = [
          originScreenAxes[0] + (dirX / dist) * scale,
          originScreenAxes[1] + (dirY / dist) * scale
        ]
      }
    }
  }

  ctx.strokeStyle = '#64748b'
  ctx.lineWidth = 2
  ctx.globalAlpha = 0.9
  ctx.beginPath()
  ctx.moveTo(Math.round(xAxisStartScreen[0]) + 0.5, Math.round(xAxisStartScreen[1]) + 0.5)
  ctx.lineTo(Math.round(xAxisEndScreen[0]) + 0.5, Math.round(xAxisEndScreen[1]) + 0.5)
  ctx.stroke()

  ctx.beginPath()
  ctx.moveTo(Math.round(yAxisStartScreen[0]) + 0.5, Math.round(yAxisStartScreen[1]) + 0.5)
  ctx.lineTo(Math.round(yAxisEndScreen[0]) + 0.5, Math.round(yAxisEndScreen[1]) + 0.5)
  ctx.stroke()

  // Skip all labels only when both base vectors are zero
  if (areZero) {
    ctx.globalAlpha = 1.0
    return
  }

  // Set label colors (different from grid/axes) - use contrasting colors for each axis
  ctx.font = 'bold 11px sans-serif'
  ctx.textBaseline = 'middle'
  ctx.globalAlpha = 1.0

  // Calculate label spacing based on screen space
  // We need to determine how many frame coordinate units fit in minLabelSpacingPx pixels
  const minLabelSpacingPx = 40
  
  const avgScreenSpacing = pixelsPerUnit(toScreen)

  let labelSpacingMultiplier = 1
  if (avgScreenSpacing > 0 && avgScreenSpacing < minLabelSpacingPx) {
    labelSpacingMultiplier = Math.ceil(minLabelSpacingPx / avgScreenSpacing)
  }
  const labelSpacing = gridStep * labelSpacingMultiplier

  // Format number helper (same as canvasDrawing.ts)
  const formatNumber = (value: number): string => {
    if (Math.abs(value - Math.round(value)) < 0.0001) {
      return Math.round(value).toString()
    }
    
    const rounded = Math.round(value * 1000) / 1000
    return rounded.toString()
  }

  // Draw X-axis labels (baseI direction) only if baseI is not zero
  // Use orange/red color for X-axis labels (more contrasting)
  if (!baseIIsZero) {
    ctx.fillStyle = '#f97316' // Orange-500 for X-axis labels (more contrasting than blue)
    ctx.textAlign = 'center'
    const startXLabel = Math.floor(expandedMinU / labelSpacing) * labelSpacing
    const endXLabel = Math.ceil(expandedMaxU / labelSpacing) * labelSpacing
    for (let x = startXLabel; x <= endXLabel; x += labelSpacing) {
      if (Math.abs(x) < 0.001) continue
      
      const labelScreen = transformToScreen([x, 0])
      
      const labelText = formatNumber(x)
      ctx.fillText(labelText, labelScreen[0], labelScreen[1] + 15)
    }
  }

  // Draw Y-axis labels (baseJ direction) only if baseJ is not zero
  // Use green color for Y-axis labels
  if (!baseJIsZero) {
    ctx.fillStyle = '#10b981' // Emerald-500 for Y-axis labels
    ctx.textAlign = 'right'
    const startYLabel = Math.floor(expandedMinV / labelSpacing) * labelSpacing
    const endYLabel = Math.ceil(expandedMaxV / labelSpacing) * labelSpacing
    for (let y = startYLabel; y <= endYLabel; y += labelSpacing) {
      if (Math.abs(y) < 0.001) continue
      
      const labelScreen = transformToScreen([0, y])
      
      const labelText = formatNumber(y)
      ctx.fillText(labelText, labelScreen[0] - 8, labelScreen[1])
    }
  }

  // Draw origin label only if at least one base vector is non-zero
  // Use neutral gray color for origin label
  if (!baseIIsZero || !baseJIsZero) {
    ctx.fillStyle = '#64748b' // Slate-500 for origin label (neutral)
    ctx.textAlign = 'right'
    ctx.textBaseline = 'top'
    ctx.fillText('0', originScreenAxes[0] - 5, originScreenAxes[1] + 5)
  }

  ctx.globalAlpha = 1.0
}

