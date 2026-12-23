import type { CameraState, Point3D } from '../types'
import { add, cross, length, normalize, scale, subtract } from '../core/math/vec'

/**
 * Rotate camera around a point in 3D space
 * @param camera Current camera state
 * @param rotationCenter Point to rotate around
 * @param deltaX Horizontal rotation (in radians)
 * @param deltaY Vertical rotation (in radians)
 * @param initialAngleOffset Optional initial angle offset to account for screen position
 * @returns New camera state
 */
export function rotateCameraAroundPoint(
  camera: CameraState,
  rotationCenter: Point3D,
  deltaX: number,
  deltaY: number,
  initialAngleOffset?: [number, number]
): CameraState {
  const { position, target } = camera
  
  // Calculate vector from rotation center to camera position
  const offset = subtract(position, rotationCenter)
  const distance = length(offset)
  
  if (distance < 0.001) {
    // Too close to rotation center, don't rotate
    return camera
  }
  
  // Convert to spherical coordinates
  // theta: horizontal angle (azimuth) around Y axis
  // phi: vertical angle (elevation) from horizontal plane
  const dx = offset[0]
  const dy = offset[1]
  const dz = offset[2]
  
  // Calculate current angles
  let theta = Math.atan2(dx, dz) // Horizontal angle (azimuth)
  const rho = Math.sqrt(dx * dx + dz * dz) // Horizontal distance
  let phi = Math.atan2(dy, rho) // Vertical angle (elevation)
  
  // Apply initial angle offset if provided (to account for screen position)
  if (initialAngleOffset) {
    theta -= initialAngleOffset[0]
    phi -= initialAngleOffset[1]
  }
  
  // Apply rotations
  const newTheta = theta + deltaX
  const newPhi = Math.max(-Math.PI / 2 + 0.1, Math.min(Math.PI / 2 - 0.1, phi + deltaY))
  
  // Convert back to cartesian coordinates
  const newRho = distance * Math.cos(newPhi)
  const newDx = newRho * Math.sin(newTheta)
  const newDy = distance * Math.sin(newPhi)
  const newDz = newRho * Math.cos(newTheta)
  
  const newOffset: Point3D = [newDx, newDy, newDz]
  const newPosition = add(rotationCenter, newOffset)
  
  // Calculate new target to keep rotation center in view
  // Use the same distance from camera to target as before, but in the direction of rotation center
  const cameraToCenter = subtract(rotationCenter, newPosition)
  const centerDistance = length(cameraToCenter)
  
  // Preserve the original distance from camera to target to prevent jumps
  const originalTargetDistance = length(subtract(target, position))
  const targetDistance = originalTargetDistance > 0.001 ? originalTargetDistance : centerDistance
  
  // Set target in the direction of rotation center, at the preserved distance
  const normalized = normalize(cameraToCenter)
  const newTarget = add(newPosition, scale(normalized, targetDistance))
  
  // Keep up vector vertical for now (can be improved later)
  const newUp: Point3D = [0, 1, 0]
  
  return {
    ...camera,
    position: newPosition,
    target: newTarget,
    up: newUp,
  }
}

/**
 * Move camera forward/backward (zoom by distance, not FOV)
 * @param camera Current camera state
 * @param delta Distance change (positive = move forward, negative = move back)
 * @param fixedDirection Optional fixed direction vector to use (prevents flipping when passing through target)
 * @returns New camera state
 */
export function zoomCameraDistance(
  camera: CameraState,
  delta: number,
  fixedDirection?: Point3D
): CameraState {
  const { position, target } = camera
  
  // Use fixed direction if provided, otherwise calculate from current camera state
  let forwardDir: Point3D
  if (fixedDirection) {
    forwardDir = fixedDirection
  } else {
    // Calculate camera's forward direction (from position to target)
    const forward = subtract(target, position)
    const forwardDistance = length(forward)
    
    if (forwardDistance > 0.001) {
      forwardDir = normalize(forward)
    } else {
      // When camera is at target, use a default forward direction
      forwardDir = [0, 0, 1]
    }
  }
  
  // Move BOTH position and target together along forward direction
  // This maintains the camera's view direction and prevents flipping
  // Positive delta = move forward (both position and target move forward)
  // Negative delta = move backward (both position and target move backward)
  const movement = scale(forwardDir, delta)
  const newPosition = add(position, movement)
  const newTarget = add(target, movement)
  
  return {
    ...camera,
    position: newPosition,
    target: newTarget,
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
  const forward = normalize(subtract(target, position))
  const right = normalize(cross(forward, up))
  const actualUp = normalize(cross(right, forward))
  
  // Pan in camera space
  const panVector = add(
    scale(right, deltaX),
    add(
      scale(actualUp, deltaY),
      scale(forward, deltaZ)
    )
  )
  
  return {
    ...camera,
    position: add(position, panVector),
    target: add(target, panVector),
  }
}
