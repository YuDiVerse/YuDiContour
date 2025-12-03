import type { CameraState, Point3D } from '../types'
import { subtract3D, normalize3D, cross3D, scale3D, add3D, magnitude3D } from './vector3D'
import { worldToScreen3D } from './coordinates3D'

/**
 * Calculate rotation angle offset from screen position
 * @param screenX Screen X coordinate
 * @param screenY Screen Y coordinate
 * @param canvasWidth Canvas width
 * @param canvasHeight Canvas height
 * @param camera Camera state
 * @returns Angle offsets [deltaX, deltaY] in radians
 */
export function screenOffsetToAngle(
  screenX: number,
  screenY: number,
  canvasWidth: number,
  canvasHeight: number,
  camera: CameraState
): [number, number] {
  // Convert screen coordinates to normalized device coordinates (-1 to 1)
  // This matches how createRayFromScreen does it
  const normalizedX = (screenX / canvasWidth) * 2 - 1
  const normalizedY = -((screenY / canvasHeight) * 2 - 1) // Negative because screen Y increases downward
  
  // Calculate FOV and aspect ratio
  const fovRad = (camera.fov * Math.PI) / 180
  const aspect = canvasWidth / canvasHeight
  const near = camera.near
  
  // Calculate dimensions of near plane (matching createRayFromScreen)
  const nearHeight = 2 * Math.tan(fovRad / 2) * near
  const nearWidth = nearHeight * aspect
  
  // Calculate angle offsets using atan (perspective projection)
  // The angle from center to the point on near plane
  const deltaX = Math.atan2(normalizedX * nearWidth / 2, near)
  const deltaY = Math.atan2(normalizedY * nearHeight / 2, near)
  
  return [deltaX, deltaY]
}

/**
 * Calculate initial angle offset from screen position of rotation center
 * This accounts for the fact that the camera is looking at target, not rotation center
 */
export function calculateInitialAngleOffset(
  rotationCenter: Point3D,
  cursorScreenX: number,
  cursorScreenY: number,
  camera: CameraState,
  canvasWidth: number,
  canvasHeight: number
): [number, number] {
  // Project rotation center to screen coordinates
  const centerScreen = worldToScreen3D(rotationCenter, camera, canvasWidth, canvasHeight)
  
  // Calculate offset from where rotation center appears to where cursor is
  const offsetX = cursorScreenX - centerScreen[0]
  const offsetY = cursorScreenY - centerScreen[1]
  
  // Convert screen offset to angle offset
  const fovRad = (camera.fov * Math.PI) / 180
  const aspect = canvasWidth / canvasHeight
  const near = camera.near
  
  const nearHeight = 2 * Math.tan(fovRad / 2) * near
  const nearWidth = nearHeight * aspect
  
  // Normalize offset to [-1, 1] range
  const normalizedOffsetX = (offsetX / canvasWidth) * 2
  const normalizedOffsetY = -(offsetY / canvasHeight) * 2 // Negative because screen Y increases downward
  
  // Calculate angle offset
  const angleX = Math.atan2(normalizedOffsetX * nearWidth / 2, near)
  const angleY = Math.atan2(normalizedOffsetY * nearHeight / 2, near)
  
  return [angleX, angleY]
}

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
  const offset = subtract3D(position, rotationCenter)
  const distance = magnitude3D(offset)
  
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
  const newPosition = add3D(rotationCenter, newOffset)
  
  // Calculate new target to keep rotation center in view
  // Use the same distance from camera to target as before, but in the direction of rotation center
  const cameraToCenter = subtract3D(rotationCenter, newPosition)
  const centerDistance = magnitude3D(cameraToCenter)
  
  // Preserve the original distance from camera to target to prevent jumps
  const originalTargetDistance = magnitude3D(subtract3D(target, position))
  const targetDistance = originalTargetDistance > 0.001 ? originalTargetDistance : centerDistance
  
  // Set target in the direction of rotation center, at the preserved distance
  const normalized = normalize3D(cameraToCenter)
  const newTarget = add3D(newPosition, scale3D(normalized, targetDistance))
  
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
 * Rotate camera around target point (legacy function for backward compatibility)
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
  return rotateCameraAroundPoint(camera, camera.target, deltaX, deltaY)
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
  
  // Calculate vector from target to position (camera offset)
  const offset = subtract3D(position, target)
  const distance = magnitude3D(offset)
  
  // Get the direction vector (normalized) - preserve this direction
  // If distance is zero or very small, use a default direction (forward along Z axis)
  let direction: Point3D
  if (distance > 0.001) {
    direction = normalize3D(offset)
  } else {
    // Default direction when at or very close to target
    // Use the current camera's forward direction if available, otherwise use [0, 0, 1]
    const forward = subtract3D(target, position)
    const forwardDist = magnitude3D(forward)
    if (forwardDist > 0.001) {
      direction = normalize3D(forward)
    } else {
      direction = [0, 0, 1] // Default forward direction
    }
  }
  
  // Calculate new distance (positive delta = move away, negative = move closer)
  // Allow infinite zoom in both directions (no minimum/maximum limits)
  const newDistance = distance + delta
  
  // Always move along the same direction vector, regardless of distance sign
  // This ensures smooth forward/backward movement without axis flipping
  const newOffset = scale3D(direction, newDistance)
  const newPosition = add3D(target, newOffset)
  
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
