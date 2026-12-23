import * as THREE from 'three'
import type { CoordinateFrame } from '../types'
import { add } from '../core/math/vec'
import { frameToWorld } from './frameSpace'
import { createArrow3D } from './rendering3D'

/**
 * Draw 3D axes for a frame based on its coordinate system
 * @param scene Three.js scene
 * @param frame The coordinate frame
 * @param allFrames All frames, to find the parents
 * @returns Group containing the axes (so it can be removed later)
 */
export function drawFrameAxes3D(
  scene: THREE.Scene,
  frame: CoordinateFrame,
  allFrames: CoordinateFrame[]
): THREE.Group {
  const group = new THREE.Group()
  
  // The arrows are the base vectors, so they end at the first grid lines
  const { origin, basis: [baseI, baseJ, baseK] } = frameToWorld(frame, allFrames)
  
  // Create arrows for each axis (bolder for better visibility)
  // Note: Using small thickness because cylinders appear much thicker than lines
  // X-axis (baseI) - red
  const xAxis = createArrow3D(origin, add(origin, baseI), 0xff0000, 0.008)
  group.add(xAxis)
  
  // Y-axis (baseJ) - green
  const yAxis = createArrow3D(origin, add(origin, baseJ), 0x00ff00, 0.008)
  group.add(yAxis)
  
  // Z-axis (baseK) - blue
  const zAxis = createArrow3D(origin, add(origin, baseK), 0x0000ff, 0.008)
  group.add(zAxis)
  
  scene.add(group)
  return group
}

