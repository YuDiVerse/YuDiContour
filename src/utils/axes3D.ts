import * as THREE from 'three'
import type { ViewportState } from '../types'

/**
 * Draw 3D axes with labels
 * @param scene Three.js scene
 * @param viewport Viewport state (for grid step configuration)
 * @param length Optional axis length (default: based on viewport)
 */
export function drawAxes3D(
  scene: THREE.Scene,
  viewport: ViewportState,
  length?: number
): void {
  // Calculate appropriate axis length based on viewport
  const axisLength = length ?? Math.max(viewport.gridStep * 5, 5)
  
  // Create axes helper
  const axesHelper = new THREE.AxesHelper(axisLength)
  scene.add(axesHelper)
  
  // Note: For text labels, we would use THREE.TextGeometry or sprites
  // For now, the axes helper provides visual axes without labels
  // Text labels will be added in a later phase if needed
}

/**
 * Create a more detailed axes visualization with arrows
 * @param scene Three.js scene
 * @param length Axis length
 * @returns Group containing axes (so it can be removed later)
 */
export function createDetailedAxes3D(
  scene: THREE.Scene,
  length: number = 5
): THREE.Group {
  const group = new THREE.Group()
  
  // X axis (red)
  // Note: linewidth is not supported in WebGL, so we use default line width
  const xMaterial = new THREE.LineBasicMaterial({ color: 0xff0000 })
  const xGeometry = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(length, 0, 0)
  ])
  const xLine = new THREE.Line(xGeometry, xMaterial)
  group.add(xLine)
  
  // Y axis (green)
  const yMaterial = new THREE.LineBasicMaterial({ color: 0x00ff00 })
  const yGeometry = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, length, 0)
  ])
  const yLine = new THREE.Line(yGeometry, yMaterial)
  group.add(yLine)
  
  // Z axis (blue)
  const zMaterial = new THREE.LineBasicMaterial({ color: 0x0000ff })
  const zGeometry = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 0, length)
  ])
  const zLine = new THREE.Line(zGeometry, zMaterial)
  group.add(zLine)
  
  scene.add(group)
  return group
}

