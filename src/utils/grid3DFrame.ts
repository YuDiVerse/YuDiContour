import * as THREE from 'three'
import type { CoordinateFrame, Point3D } from '../types'
import { getBaseVectors3D, point2DTo3D } from './modeCompatibility'
import { scale3D, magnitude3D } from './vector3D'

/**
 * Create a grid plane aligned with two base vectors
 * Grid lines are drawn at integer intervals (0, 1, 2, 3...) along each base vector direction
 * @param origin Origin point of the grid
 * @param vec1 First base vector (defines first grid direction)
 * @param vec2 Second base vector (defines second grid direction)
 * @param color Grid line color (default/unselected)
 * @param gridRange Range of grid lines to draw (e.g., 5 means lines from -5 to +5)
 * @param selectedColor Color to use when selected (mix of base vector colors)
 * @param isSelected Whether this grid is part of a selected frame
 * @param isHovered Whether this grid is part of a hovered frame
 * @returns Group containing grid lines
 */
function createAlignedGrid(
  origin: Point3D,
  vec1: Point3D,
  vec2: Point3D,
  color: number,
  gridRange: number = 5,
  selectedColor: number | null = null,
  isSelected: boolean = false,
  isHovered: boolean = false
): THREE.Group {
  const group = new THREE.Group()
  
  // Create positions array for grid lines
  const positions: number[] = []
  
  // Lines parallel to vec1 (varying along vec2 direction)
  // These lines are drawn at integer intervals along vec2
  for (let i = -gridRange; i <= gridRange; i++) {
    // Offset along vec2 direction by i units (scaled by vec2 magnitude)
    const offset2 = scale3D(vec2, i)
    
    // Start and end points of the line, extending along vec1 direction
    // Extend from -gridRange to +gridRange along vec1
    const start = [
      origin[0] + offset2[0] - vec1[0] * gridRange,
      origin[1] + offset2[1] - vec1[1] * gridRange,
      origin[2] + offset2[2] - vec1[2] * gridRange,
    ]
    const end = [
      origin[0] + offset2[0] + vec1[0] * gridRange,
      origin[1] + offset2[1] + vec1[1] * gridRange,
      origin[2] + offset2[2] + vec1[2] * gridRange,
    ]
    positions.push(start[0], start[1], start[2], end[0], end[1], end[2])
  }
  
  // Lines parallel to vec2 (varying along vec1 direction)
  // These lines are drawn at integer intervals along vec1
  for (let i = -gridRange; i <= gridRange; i++) {
    // Offset along vec1 direction by i units (scaled by vec1 magnitude)
    const offset1 = scale3D(vec1, i)
    
    // Start and end points of the line, extending along vec2 direction
    // Extend from -gridRange to +gridRange along vec2
    const start = [
      origin[0] + offset1[0] - vec2[0] * gridRange,
      origin[1] + offset1[1] - vec2[1] * gridRange,
      origin[2] + offset1[2] - vec2[2] * gridRange,
    ]
    const end = [
      origin[0] + offset1[0] + vec2[0] * gridRange,
      origin[1] + offset1[1] + vec2[1] * gridRange,
      origin[2] + offset1[2] + vec2[2] * gridRange,
    ]
    positions.push(start[0], start[1], start[2], end[0], end[1], end[2])
  }
  
  // Create geometry and material
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  
  // Determine final color based on selection/hover state
  let finalColor = color
  let finalOpacity = 0.5
  let lineWidth = 1
  
  if (isSelected && selectedColor !== null) {
    finalColor = selectedColor // Use mixed color of base vectors
    finalOpacity = 0.8
    lineWidth = 2
  } else if (isHovered) {
    finalColor = 0xffffff // Bright white for hover
    finalOpacity = 0.8
    lineWidth = 1.5
  }
  
  const material = new THREE.LineBasicMaterial({ 
    color: finalColor, 
    opacity: finalOpacity, 
    transparent: true,
    linewidth: lineWidth
  })
  
  const lines = new THREE.LineSegments(geometry, material)
  group.add(lines)
  
  return group
}

/**
 * Create 3D grid helpers for a frame based on its base vectors
 * Creates three separate grids aligned with base vector pairs:
 * - Grid 1: Spanned by baseI and baseJ
 * - Grid 2: Spanned by baseI and baseK
 * - Grid 3: Spanned by baseJ and baseK
 * @param frame The coordinate frame
 * @param selectedFrameId ID of selected frame (for highlighting)
 * @param hoveredFrameId ID of hovered frame (for hover effect)
 * @returns Array of Group objects (one for each plane)
 */
export function createFrameGrid3D(
  frame: CoordinateFrame,
  selectedFrameId: string | null = null,
  hoveredFrameId: string | null = null
): THREE.Group[] {
  const grids: THREE.Group[] = []
  
  // Get 3D base vectors (using baseI3D/baseJ3D if available)
  const { i: baseI, j: baseJ, k: baseK } = getBaseVectors3D(frame)
  
  // Get origin
  const origin = frame.origin3D || point2DTo3D(frame.origin, 0)
  
  // Calculate grid range based on base vector magnitudes
  // Grid lines are drawn at integer intervals (0, 1, 2, 3...)
  // The range determines how many grid lines to draw in each direction
  const iMag = magnitude3D(baseI)
  const jMag = magnitude3D(baseJ)
  const kMag = magnitude3D(baseK)
  const maxMag = Math.max(iMag, jMag, kMag)
  
  // Use a reasonable grid range that scales with vector magnitudes
  // For unit vectors (magnitude 1), use range of 5
  // For larger vectors, scale proportionally but cap at reasonable limits
  const gridRange = Math.max(3, Math.min(10, Math.ceil(maxMag * 2)))
  
  // Check if this frame is selected or hovered
  const isSelected = frame.id === selectedFrameId
  const isHovered = frame.id === hoveredFrameId
  
  // Base vector colors (matching axis colors)
  const baseIColor = 0xff0000 // Red (X-axis)
  const baseJColor = 0x00ff00 // Green (Y-axis)
  const baseKColor = 0x0000ff // Blue (Z-axis)
  
  // Mix colors for selected grids: average RGB components
  const mixColors = (color1: number, color2: number): number => {
    const r1 = (color1 >> 16) & 0xff
    const g1 = (color1 >> 8) & 0xff
    const b1 = color1 & 0xff
    const r2 = (color2 >> 16) & 0xff
    const g2 = (color2 >> 8) & 0xff
    const b2 = color2 & 0xff
    // Average the RGB components
    const r = Math.round((r1 + r2) / 2)
    const g = Math.round((g1 + g2) / 2)
    const b = Math.round((b1 + b2) / 2)
    return (r << 16) | (g << 8) | b
  }
  
  // Grid 1: Spanned by baseI and baseJ (XY plane in frame coordinates)
  // Mixed color: Red + Green = Yellow
  const gridIJColor = mixColors(baseIColor, baseJColor) // 0xffff00 (yellow)
  const gridIJ = createAlignedGrid(origin, baseI, baseJ, 0x888888, gridRange, gridIJColor, isSelected, isHovered)
  grids.push(gridIJ)
  
  // Grid 2: Spanned by baseI and baseK (XZ plane in frame coordinates)
  // Mixed color: Red + Blue = Magenta
  const gridIKColor = mixColors(baseIColor, baseKColor) // 0xff00ff (magenta)
  const gridIK = createAlignedGrid(origin, baseI, baseK, 0x666666, gridRange, gridIKColor, isSelected, isHovered)
  grids.push(gridIK)
  
  // Grid 3: Spanned by baseJ and baseK (YZ plane in frame coordinates)
  // Mixed color: Green + Blue = Cyan
  const gridJKColor = mixColors(baseJColor, baseKColor) // 0x00ffff (cyan)
  const gridJK = createAlignedGrid(origin, baseJ, baseK, 0x777777, gridRange, gridJKColor, isSelected, isHovered)
  grids.push(gridJK)
  
  return grids
}

