import * as THREE from 'three'

/**
 * Create a 3D grid helper
 * @param size Grid size (total extent)
 * @param divisions Number of divisions
 * @param color Grid color (default: gray)
 * @returns GridHelper object
 */
export function createGrid3D(
  size: number = 10,
  divisions: number = 10,
  color: number = 0x888888
): THREE.GridHelper {
  return new THREE.GridHelper(size, divisions, color, color)
}

/**
 * Create 3D axes helper
 * @param length Length of each axis
 * @param colors Optional colors for X, Y, Z axes (default: red, green, blue)
 * @returns Group containing three axes
 */
export function createAxes3D(
  length: number = 5,
  colors?: { x?: number; y?: number; z?: number }
): THREE.Group {
  const group = new THREE.Group()
  
  // Default colors: X=red, Y=green, Z=blue
  const xColor = colors?.x ?? 0xff0000
  const yColor = colors?.y ?? 0x00ff00
  const zColor = colors?.z ?? 0x0000ff
  
  // Create axes using ArrowHelper
  // Note: linewidth is not supported in WebGL, so we skip it
  const xAxis = new THREE.ArrowHelper(
    new THREE.Vector3(1, 0, 0),
    new THREE.Vector3(0, 0, 0),
    length,
    xColor,
    length * 0.1,
    length * 0.05
  )
  
  const yAxis = new THREE.ArrowHelper(
    new THREE.Vector3(0, 1, 0),
    new THREE.Vector3(0, 0, 0),
    length,
    yColor,
    length * 0.1,
    length * 0.05
  )
  
  const zAxis = new THREE.ArrowHelper(
    new THREE.Vector3(0, 0, 1),
    new THREE.Vector3(0, 0, 0),
    length,
    zColor,
    length * 0.1,
    length * 0.05
  )
  
  group.add(xAxis)
  group.add(yAxis)
  group.add(zAxis)
  
  return group
}

