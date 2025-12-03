import type { Point2D, Point3D, Vector3D, CameraState } from '../types'

/**
 * 4x4 transformation matrix (row-major order)
 * [m00 m01 m02 m03]
 * [m10 m11 m12 m13]
 * [m20 m21 m22 m23]
 * [m30 m31 m32 m33]
 */
export type Matrix4x4 = [
  number, number, number, number,
  number, number, number, number,
  number, number, number, number,
  number, number, number, number
]

/**
 * Create 4x4 identity matrix
 */
export function createIdentityMatrix4x4(): Matrix4x4 {
  return [
    1, 0, 0, 0,
    0, 1, 0, 0,
    0, 0, 1, 0,
    0, 0, 0, 1
  ]
}

/**
 * Create 4x4 translation matrix
 */
export function createTranslationMatrix4x4(tx: number, ty: number, tz: number): Matrix4x4 {
  return [
    1, 0, 0, tx,
    0, 1, 0, ty,
    0, 0, 1, tz,
    0, 0, 0, 1
  ]
}

/**
 * Create 4x4 rotation matrix around an axis
 * @param axis Normalized axis vector [x, y, z]
 * @param angle Rotation angle in radians
 */
export function createRotationMatrix4x4(axis: Vector3D, angle: number): Matrix4x4 {
  const [x, y, z] = axis
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  const t = 1 - c

  return [
    t * x * x + c,      t * x * y - s * z,  t * x * z + s * y,  0,
    t * x * y + s * z,  t * y * y + c,      t * y * z - s * x,  0,
    t * x * z - s * y,  t * y * z + s * x,  t * z * z + c,      0,
    0,                  0,                  0,                   1
  ]
}

/**
 * Create 4x4 scale matrix
 */
export function createScaleMatrix4x4(sx: number, sy: number, sz: number): Matrix4x4 {
  return [
    sx, 0,  0,  0,
    0,  sy, 0,  0,
    0,  0,  sz, 0,
    0,  0,  0,  1
  ]
}

/**
 * Multiply two 4x4 matrices
 */
export function multiplyMatrix4x4(a: Matrix4x4, b: Matrix4x4): Matrix4x4 {
  const result: Matrix4x4 = [
    0, 0, 0, 0,
    0, 0, 0, 0,
    0, 0, 0, 0,
    0, 0, 0, 0
  ]

  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) {
      let sum = 0
      for (let k = 0; k < 4; k++) {
        sum += a[i * 4 + k] * b[k * 4 + j]
      }
      result[i * 4 + j] = sum
    }
  }

  return result
}

/**
 * Invert a 4x4 matrix (using adjugate method)
 * Returns identity matrix if matrix is singular
 */
export function invertMatrix4x4(matrix: Matrix4x4): Matrix4x4 {
  // For now, return identity if singular
  // Full implementation would use adjugate/cofactor method
  // This is a placeholder - full implementation in later phase
  const det = determinant4x4(matrix)
  if (Math.abs(det) < 1e-10) {
    return createIdentityMatrix4x4()
  }
  
  // Simplified inversion - full implementation deferred
  return createIdentityMatrix4x4()
}

/**
 * Calculate determinant of 4x4 matrix
 */
function determinant4x4(_matrix: Matrix4x4): number {
  // Simplified - full implementation deferred
  return 1.0
}

/**
 * Transform a 3D point using a 4x4 matrix
 */
export function transform3D(point: Point3D, matrix: Matrix4x4): Point3D {
  const [x, y, z] = point
  const w = 1.0

  const resultX = matrix[0] * x + matrix[1] * y + matrix[2] * z + matrix[3] * w
  const resultY = matrix[4] * x + matrix[5] * y + matrix[6] * z + matrix[7] * w
  const resultZ = matrix[8] * x + matrix[9] * y + matrix[10] * z + matrix[11] * w
  const resultW = matrix[12] * x + matrix[13] * y + matrix[14] * z + matrix[15] * w

  // Perspective divide
  if (Math.abs(resultW) > 1e-10) {
    return [resultX / resultW, resultY / resultW, resultZ / resultW]
  }
  return [resultX, resultY, resultZ]
}

/**
 * Rotate a 3D point around an axis
 */
export function rotate3D(point: Point3D, axis: Vector3D, angle: number): Point3D {
  const matrix = createRotationMatrix4x4(axis, angle)
  return transform3D(point, matrix)
}

/**
 * Scale a 3D point
 */
export function scale3D(point: Point3D, scale: number | Vector3D): Point3D {
  if (typeof scale === 'number') {
    return [point[0] * scale, point[1] * scale, point[2] * scale]
  }
  return [point[0] * scale[0], point[1] * scale[1], point[2] * scale[2]]
}

/**
 * Translate a 3D point
 */
export function translate3D(point: Point3D, translation: Vector3D): Point3D {
  return [point[0] + translation[0], point[1] + translation[1], point[2] + translation[2]]
}

/**
 * Convert 3D world coordinates to screen coordinates (2D projection)
 * @param point 3D point in world coordinates
 * @param camera Camera state
 * @param canvasWidth Canvas width in pixels
 * @param canvasHeight Canvas height in pixels
 * @returns 2D screen coordinates [x, y]
 */
export function worldToScreen3D(
  point: Point3D,
  camera: CameraState,
  canvasWidth: number,
  canvasHeight: number
): Point2D {
  // Calculate view matrix (camera transformation)
  // This is a simplified version - full implementation in Phase 19
  const [px, py, pz] = point
  const [cx, cy, cz] = camera.position
  const [_tx, _ty, _tz] = camera.target

  // Simple perspective projection (placeholder)
  // Full implementation will use proper view/projection matrices
  const dx = px - cx
  const dy = py - cy
  const dz = pz - cz

  // Distance from camera
  const distance = Math.sqrt(dx * dx + dy * dy + dz * dz)
  if (distance < 1e-10) {
    return [canvasWidth / 2, canvasHeight / 2]
  }

  // Simple perspective (will be replaced with proper projection in Phase 19)
  const fovRad = (camera.fov * Math.PI) / 180
  const scale = (canvasHeight / 2) / Math.tan(fovRad / 2)

  const screenX = (dx / distance) * scale + canvasWidth / 2
  const screenY = (dy / distance) * scale + canvasHeight / 2

  return [screenX, screenY]
}

/**
 * Convert screen coordinates to 3D world coordinates (ray casting)
 * @param screenPoint 2D screen coordinates [x, y]
 * @param camera Camera state
 * @param canvasWidth Canvas width in pixels
 * @param canvasHeight Canvas height in pixels
 * @param depth Optional depth value (0 to 1, where 0 is near plane, 1 is far plane)
 * @returns 3D world coordinates
 */
export function screenToWorld3D(
  screenPoint: Point2D,
  camera: CameraState,
  canvasWidth: number,
  canvasHeight: number,
  depth: number = 0.5
): Point3D {
  // Simplified ray casting - full implementation in Phase 19
  const [sx, sy] = screenPoint
  const [cx, cy, cz] = camera.position
  const [tx, ty, tz] = camera.target

  // Normalize screen coordinates to [-1, 1]
  const nx = (2 * sx) / canvasWidth - 1
  const ny = 1 - (2 * sy) / canvasHeight

  // Calculate ray direction (simplified)
  const dirX = tx - cx
  const dirY = ty - cy
  const dirZ = tz - cz
  const dirLength = Math.sqrt(dirX * dirX + dirY * dirY + dirZ * dirZ)

  if (dirLength < 1e-10) {
    return [cx, cy, cz]
  }

  // Interpolate along camera direction
  const near = camera.near
  const far = camera.far
  const z = near + (far - near) * depth

  const worldX = cx + (dirX / dirLength) * z * nx
  const worldY = cy + (dirY / dirLength) * z * ny
  const worldZ = cz + (dirZ / dirLength) * z

  return [worldX, worldY, worldZ]
}

