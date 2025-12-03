import type { CameraState, Point3D } from '../types'
import { subtract3D, normalize3D, cross3D, scale3D, add3D, magnitude3D } from './vector3D'

/**
 * Rotate camera around target point
 * @param camera Current camera state
 * @param deltaX Horizontal rotation (in radians)
 * @param deltaY Vertical rotation (in radians)
 * @returns New camera state
 */
export function rotateCameraAroundTarget(
  camera: CameraState,
  deltaX: number,
  deltaY: number
): CameraState {
  const { position, target, up } = camera
  
  // Calculate vector from target to position (camera offset)
  const offset = subtract3D(position, target)
  const distance = magnitude3D(offset)
  
  if (distance < 0.001) {
    // Too close to target, don't rotate
    return camera
  }
  
  // Normalize offset
  const normalizedOffset = normalize3D(offset)
  
  // Convert to spherical coordinates
  // theta: horizontal angle (azimuth) around Y axis
  // phi: vertical angle (elevation) from horizontal plane
  const dx = offset[0]
  const dy = offset[1]
  const dz = offset[2]
  
  // Calculate current angles
  const theta = Math.atan2(dx, dz) // Horizontal angle (azimuth)
  const rho = Math.sqrt(dx * dx + dz * dz) // Horizontal distance
  const phi = Math.atan2(dy, rho) // Vertical angle (elevation)
  
  // Apply rotations
  const newTheta = theta + deltaX
  const newPhi = Math.max(-Math.PI / 2 + 0.1, Math.min(Math.PI / 2 - 0.1, phi + deltaY))
  
  // Convert back to cartesian coordinates
  const newRho = distance * Math.cos(newPhi)
  const newDx = newRho * Math.sin(newTheta)
  const newDy = distance * Math.sin(newPhi)
  const newDz = newRho * Math.cos(newTheta)
  
  const newOffset: Point3D = [newDx, newDy, newDz]
  const newPosition = add3D(target, newOffset)
  
  // Keep up vector vertical for now (can be improved later)
  const newUp: Point3D = [0, 1, 0]
  
  return {
    ...camera,
    position: newPosition,
    up: newUp,
  }
}

/**
 * Move camera forward/backward (zoom by distance, not FOV)
 * @param camera Current camera state
 * @param delta Distance change (positive = move forward, negative = move back)
 * @returns New camera state
 */
export function zoomCameraDistance(
  camera: CameraState,
  delta: number
): CameraState {
  const { position, target } = camera
  
  // Calculate direction from target to position
  const direction = subtract3D(position, target)
  const distance = magnitude3D(direction)
  
  // Calculate new distance
  const newDistance = Math.max(0.1, distance + delta)
  
  // Normalize direction and scale to new distance
  const normalized = normalize3D(direction)
  const newDirection = scale3D(normalized, newDistance)
  const newPosition = add3D(target, newDirection)
  
  return {
    ...camera,
    position: newPosition,
  }
}

/**
 * Pan camera (translate position and target together)
 * @param camera Current camera state
 * @param deltaX Horizontal pan
 * @param deltaY Vertical pan
 * @param deltaZ Depth pan
 * @returns New camera state
 */
export function panCamera(
  camera: CameraState,
  deltaX: number,
  deltaY: number,
  deltaZ: number
): CameraState {
  const { position, target, up } = camera
  
  // Calculate camera right and forward vectors
  const forward = normalize3D(subtract3D(target, position))
  const right = normalize3D(cross3D(forward, up))
  const actualUp = normalize3D(cross3D(right, forward))
  
  // Pan in camera space
  const panVector = add3D(
    scale3D(right, deltaX),
    add3D(
      scale3D(actualUp, deltaY),
      scale3D(forward, deltaZ)
    )
  )
  
  return {
    ...camera,
    position: add3D(position, panVector),
    target: add3D(target, panVector),
  }
}

