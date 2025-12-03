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
  const { position, target } = camera
  
  // Calculate camera direction and distance
  const direction = subtract3D(target, position)
  const distance = magnitude3D(direction)
  
  // Horizontal rotation: rotate around up vector
  // Vertical rotation: rotate around right vector
  // For simplicity, we'll use a spherical coordinate approach
  
  // Convert to spherical coordinates
  const dx = direction[0]
  const dy = direction[1]
  const dz = direction[2]
  
  // Calculate angles
  const theta = Math.atan2(dx, dz) // Horizontal angle
  const phi = Math.asin(dy / distance) // Vertical angle
  
  // Apply rotations
  const newTheta = theta + deltaX
  const newPhi = Math.max(-Math.PI / 2 + 0.1, Math.min(Math.PI / 2 - 0.1, phi + deltaY))
  
  // Convert back to cartesian
  const newDx = distance * Math.sin(newPhi) * Math.sin(newTheta)
  const newDy = distance * Math.cos(newPhi)
  const newDz = distance * Math.sin(newPhi) * Math.cos(newTheta)
  
  const newDirection: Point3D = [newDx, newDy, newDz]
  const newPosition = subtract3D(target, newDirection)
  
  // Calculate new up vector (try to keep it as vertical as possible)
  const newUp: Point3D = [0, 1, 0] // Keep up vector vertical for now
  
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

