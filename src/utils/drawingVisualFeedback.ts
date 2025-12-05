import * as THREE from 'three'
import type { Point3D, CameraState, CoordinateFrame } from '../types'
import { createArrow3D } from './rendering3D'
import { magnitude3D, subtract3D } from './vector3D'

/**
 * Calculate scale factor to maintain fixed screen size regardless of camera distance
 * @param position World position of the object
 * @param camera Camera state
 * @param targetScreenSize Target size in screen pixels
 * @param canvasHeight Canvas height in pixels
 * @returns Scale factor to apply to world-space size
 */
function calculateScreenSpaceScale(
  position: Point3D,
  camera: CameraState,
  targetScreenSize: number,
  canvasHeight: number = 600
): number {
  // Calculate distance from camera to position
  const cameraToPoint = subtract3D(position, camera.position)
  const distance = magnitude3D(cameraToPoint)
  
  if (distance < 0.001) {
    return 1.0 // Avoid division by zero
  }
  
  // Calculate world-space size needed for target screen size
  // Using perspective projection: screenSize = worldSize * (canvasHeight / 2) / (distance * tan(fov/2))
  const fovRad = (camera.fov * Math.PI) / 180
  const worldSizeForScreenSize = (targetScreenSize * distance * Math.tan(fovRad / 2)) / (canvasHeight / 2)
  
  // Return scale factor (assuming base size of 1.0)
  return worldSizeForScreenSize
}

/**
 * Create origin marker for drawing feedback
 * Size is fixed in screen space regardless of camera distance
 */
export function createOriginMarker(
  position: Point3D,
  _parentFrame: CoordinateFrame | null,
  camera: CameraState,
  canvasHeight: number = 600
): THREE.Group {
  const group = new THREE.Group()
  
  // Calculate scale to maintain fixed screen size (target: 64 pixels)
  const scale = calculateScreenSpaceScale(position, camera, 64, canvasHeight)
  
  // Create a small sphere at the origin
  const geometry = new THREE.SphereGeometry(0.05 * scale, 16, 16)
  const material = new THREE.MeshBasicMaterial({ 
    color: 0xffff00, // Yellow
    transparent: true,
    opacity: 0.9
  })
  const sphere = new THREE.Mesh(geometry, material)
  group.add(sphere)
  
  // Add a crosshair for better visibility
  const crosshairSize = 0.1 * scale
  const crosshairMaterial = new THREE.LineBasicMaterial({ color: 0xffffff, linewidth: 2 })
  
  // X-axis crosshair
  const xGeometry = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(-crosshairSize, 0, 0),
    new THREE.Vector3(crosshairSize, 0, 0)
  ])
  const xLine = new THREE.Line(xGeometry, crosshairMaterial)
  group.add(xLine)
  
  // Y-axis crosshair
  const yGeometry = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, -crosshairSize, 0),
    new THREE.Vector3(0, crosshairSize, 0)
  ])
  const yLine = new THREE.Line(yGeometry, crosshairMaterial)
  group.add(yLine)
  
  // Z-axis crosshair
  const zGeometry = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, 0, -crosshairSize),
    new THREE.Vector3(0, 0, crosshairSize)
  ])
  const zLine = new THREE.Line(zGeometry, crosshairMaterial)
  group.add(zLine)
  
  // Position the marker
  group.position.set(position[0], position[1], position[2])
  
  return group
}

/**
 * Create base vector preview arrow
 * Thickness is fixed in screen space regardless of camera distance
 */
export function createBaseVectorPreview(
  origin: Point3D,
  endPoint: Point3D,
  _parentFrame: CoordinateFrame | null,
  camera: CameraState,
  canvasHeight: number = 600
): THREE.Group {
  const group = new THREE.Group()
  
  // Calculate vector from origin to end point
  const vector: Point3D = [
    endPoint[0] - origin[0],
    endPoint[1] - origin[1],
    endPoint[2] - origin[2]
  ]
  const length = magnitude3D(vector)
  
  if (length < 0.001) {
    // Vector too small, don't draw
    return group
  }
  
  // Calculate scale to maintain fixed screen size for arrow thickness (target: 10 pixels)
  // Use midpoint between origin and endPoint for distance calculation
  const midpoint: Point3D = [
    (origin[0] + endPoint[0]) / 2,
    (origin[1] + endPoint[1]) / 2,
    (origin[2] + endPoint[2]) / 2
  ]
  const scale = calculateScreenSpaceScale(midpoint, camera, 10, canvasHeight)
  
  // Create arrow using existing arrow creation function
  // createArrow3D takes start and end points, not origin and direction
  // Use scale directly as thickness (it's already calculated for 10 pixels screen size)
  const arrow = createArrow3D(origin, endPoint, 0x00ff00, 0.1 * scale) // Green color, screen-space thickness
  
  group.add(arrow)
  
  return group
}

