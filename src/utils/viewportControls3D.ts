import type { CoordinateFrame, ViewportState, CameraState, Point3D } from '../types'

/**
 * Move camera to frame origin
 * @param frame The frame
 * @param camera Current camera state
 * @returns Updated camera state with target at frame origin
 */
export function moveCameraToOrigin(
  frame: CoordinateFrame,
  camera: CameraState
): CameraState {
  // Get frame origin in 3D world coordinates
  const origin3D: Point3D = frame.origin3D || [frame.origin[0], frame.origin[1], 0]

  // Calculate camera position relative to origin
  // Maintain the same distance and angle, but center on origin
  const currentDistance = Math.sqrt(
    Math.pow(camera.position[0] - camera.target[0], 2) +
    Math.pow(camera.position[1] - camera.target[1], 2) +
    Math.pow(camera.position[2] - camera.target[2], 2)
  )

  // Calculate direction from camera to target
  const dx = camera.position[0] - camera.target[0]
  const dy = camera.position[1] - camera.target[1]
  const dz = camera.position[2] - camera.target[2]

  // Normalize direction
  const length = Math.sqrt(dx * dx + dy * dy + dz * dz)
  if (length < 1e-10) {
    // Default position if camera and target are at same point
    return {
      ...camera,
      target: origin3D,
      position: [
        origin3D[0] + 5,
        origin3D[1] + 5,
        origin3D[2] + 5,
      ] as Point3D,
    }
  }

  const dirX = dx / length
  const dirY = dy / length
  const dirZ = dz / length

  // New camera position maintains same distance and direction from origin
  const newPosition: Point3D = [
    origin3D[0] + dirX * currentDistance,
    origin3D[1] + dirY * currentDistance,
    origin3D[2] + dirZ * currentDistance,
  ]

  return {
    ...camera,
    target: origin3D,
    position: newPosition,
  }
}

/**
 * Reset viewport zoom to default
 * @param _frame The frame (unused, kept for API consistency)
 * @param viewport Current viewport state
 * @returns Updated viewport state with zoom reset to 1.0
 */
export function resetViewportZoom(
  _frame: CoordinateFrame,
  viewport: ViewportState
): ViewportState {
  return {
    ...viewport,
    zoom: 1.0,
    // Preserve camera position and target
  }
}
