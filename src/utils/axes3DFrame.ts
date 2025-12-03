import * as THREE from 'three'
import type { CoordinateFrame, Point3D } from '../types'
import { point2DTo3D } from './modeCompatibility'
import { createArrow3D } from './rendering3D'

/**
 * Draw 3D axes for a frame based on its coordinate system
 * @param scene Three.js scene
 * @param frame The coordinate frame
 * @param length Optional axis length (default: based on base vector magnitudes)
 * @returns Group containing the axes (so it can be removed later)
 */
export function drawFrameAxes3D(
  scene: THREE.Scene,
  frame: CoordinateFrame,
  length?: number
): THREE.Group {
  const group = new THREE.Group()
  
  // Get 3D base vectors
  const baseI: Point3D = point2DTo3D(frame.baseI, 0)
  const baseJ: Point3D = point2DTo3D(frame.baseJ, 0)
  const baseK = frame.baseK || [0, 0, 1]
  
  // Get origin
  const origin = frame.origin3D || point2DTo3D(frame.origin, 0)
  
  // Calculate axis length based on base vector magnitudes
  const iMag = Math.sqrt(baseI[0] ** 2 + baseI[1] ** 2 + baseI[2] ** 2)
  const jMag = Math.sqrt(baseJ[0] ** 2 + baseJ[1] ** 2 + baseJ[2] ** 2)
  const kMag = Math.sqrt(baseK[0] ** 2 + baseK[1] ** 2 + baseK[2] ** 2)
  
  const axisLength = length || Math.max(iMag, jMag, kMag) * 2
  
  // Calculate end points for each axis
  const iEnd: Point3D = [
    origin[0] + baseI[0] * axisLength,
    origin[1] + baseI[1] * axisLength,
    origin[2] + baseI[2] * axisLength
  ]
  
  const jEnd: Point3D = [
    origin[0] + baseJ[0] * axisLength,
    origin[1] + baseJ[1] * axisLength,
    origin[2] + baseJ[2] * axisLength
  ]
  
  const kEnd: Point3D = [
    origin[0] + baseK[0] * axisLength,
    origin[1] + baseK[1] * axisLength,
    origin[2] + baseK[2] * axisLength
  ]
  
  // Create arrows for each axis
  // X-axis (baseI) - red
  const xAxis = createArrow3D(origin, iEnd, 0xff0000, 0.1)
  group.add(xAxis)
  
  // Y-axis (baseJ) - green
  const yAxis = createArrow3D(origin, jEnd, 0x00ff00, 0.1)
  group.add(yAxis)
  
  // Z-axis (baseK) - blue
  const zAxis = createArrow3D(origin, kEnd, 0x0000ff, 0.1)
  group.add(zAxis)
  
  scene.add(group)
  return group
}

