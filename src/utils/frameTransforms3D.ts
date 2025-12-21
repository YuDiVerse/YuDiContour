import type { CoordinateFrame, ViewportState, Point2D, Point3D, CameraState } from '../types'
import { worldToScreen3D, screenToWorld3D } from './coordinates3D'
import { createRayFromScreen, intersectRayWithPlane } from './rayCasting3D'
import { getBaseVectors3D, point2DTo3D } from './modeCompatibility'
import { magnitude3D } from './vector3D'

/**
 * Transform a 3D point from frame coordinates to screen coordinates
 * Accounts for frame's viewport pan and zoom, and 3D camera
 */
export function frameToScreen3D(
  point: Point3D,
  frame: CoordinateFrame,
  _parentViewport: ViewportState,
  camera: CameraState,
  canvasWidth: number,
  canvasHeight: number
): Point2D {
  const [u, v, w] = point
  const { viewport: frameViewport } = frame
  
  const frameU = u - (frameViewport.x || 0)
  const frameV = v - (frameViewport.y || 0)
  const frameW = w - ((frameViewport as any).z || 0)
  
  const scaledU = frameU * frameViewport.zoom
  const scaledV = frameV * frameViewport.zoom
  const scaledW = frameW * frameViewport.zoom
  
  const baseI3D = frame.baseI3D
  const baseJ3D = frame.baseJ3D
  const baseI: Point3D = baseI3D || [frame.baseI[0], frame.baseI[1], 0]
  const baseJ: Point3D = baseJ3D || [frame.baseJ[0], frame.baseJ[1], 0]
  const baseK = frame.baseK || [0, 0, 1]
  
  const origin = frame.origin3D || [frame.origin[0], frame.origin[1], 0]
  
  const parentX = origin[0] + scaledU * baseI[0] + scaledV * baseJ[0] + scaledW * baseK[0]
  const parentY = origin[1] + scaledU * baseI[1] + scaledV * baseJ[1] + scaledW * baseK[1]
  const parentZ = origin[2] + scaledU * baseI[2] + scaledV * baseJ[2] + scaledW * baseK[2]
  
  return worldToScreen3D([parentX, parentY, parentZ], camera, canvasWidth, canvasHeight)
}

/**
 * Transform a point from screen coordinates to 3D frame coordinates
 * Inverse of frameToScreen3D
 */
export function screenToFrame3D(
  screenPoint: Point2D,
  frame: CoordinateFrame,
  _parentViewport: ViewportState,
  camera: CameraState,
  canvasWidth: number,
  canvasHeight: number
): Point3D {
  const ray = createRayFromScreen([screenPoint[0], screenPoint[1], 0], camera, canvasWidth, canvasHeight)
  
  const { i: baseI, j: baseJ } = getBaseVectors3D(frame)
  const origin = frame.origin3D || point2DTo3D(frame.origin, 0)
  
  const iMag = magnitude3D(baseI)
  const jMag = magnitude3D(baseJ)
  const maxMag = Math.max(iMag, jMag)
  const gridRange = Math.max(10, Math.ceil(maxMag * 3))
  
  const intersection = intersectRayWithPlane(ray.origin, ray.direction, origin, baseI, baseJ, gridRange)
  
  if (intersection) {
    const framePoint = parentToFrame3D(intersection, frame)
    return framePoint
  }
  
  const worldPoint = screenToWorld3D(screenPoint, camera, canvasWidth, canvasHeight, 0.5)
  return parentToFrame3D(worldPoint, frame)
}

/**
 * Transform a 3D point from frame coordinates to parent (world) coordinates
 * Applies frame viewport pan/zoom before transforming
 */
export function frameToParent3D(point: Point3D, frame: CoordinateFrame): Point3D {
  const [u, v, w] = point
  const { viewport: frameViewport } = frame
  
  const frameU = u - (frameViewport.x || 0)
  const frameV = v - (frameViewport.y || 0)
  const frameW = w - ((frameViewport as any).z || 0)
  const scaledU = frameU * frameViewport.zoom
  const scaledV = frameV * frameViewport.zoom
  const scaledW = frameW * frameViewport.zoom
  
  const baseI3D = frame.baseI3D
  const baseJ3D = frame.baseJ3D
  const baseI: Point3D = baseI3D || [frame.baseI[0], frame.baseI[1], 0]
  const baseJ: Point3D = baseJ3D || [frame.baseJ[0], frame.baseJ[1], 0]
  const baseK = frame.baseK || [0, 0, 1]
  const origin = frame.origin3D || [frame.origin[0], frame.origin[1], 0]
  
  const parentX = origin[0] + scaledU * baseI[0] + scaledV * baseJ[0] + scaledW * baseK[0]
  const parentY = origin[1] + scaledU * baseI[1] + scaledV * baseJ[1] + scaledW * baseK[1]
  const parentZ = origin[2] + scaledU * baseI[2] + scaledV * baseJ[2] + scaledW * baseK[2]
  
  return [parentX, parentY, parentZ]
}

/**
 * Transform a 3D point from parent (world) coordinates to frame coordinates
 * Inverse of frameToParent3D (without viewport pan/zoom)
 */
export function parentToFrame3D(point: Point3D, frame: CoordinateFrame): Point3D {
  const [px, py, pz] = point
  const origin = frame.origin3D || [frame.origin[0], frame.origin[1], 0]
  const dx = px - origin[0]
  const dy = py - origin[1]
  const dz = pz - origin[2]
  
  const baseI3D = frame.baseI3D
  const baseJ3D = frame.baseJ3D
  const baseI: Point3D = baseI3D || [frame.baseI[0], frame.baseI[1], 0]
  const baseJ: Point3D = baseJ3D || [frame.baseJ[0], frame.baseJ[1], 0]
  const baseK = frame.baseK || [0, 0, 1]
  
  const iMag = Math.sqrt(baseI[0] * baseI[0] + baseI[1] * baseI[1] + baseI[2] * baseI[2])
  const jMag = Math.sqrt(baseJ[0] * baseJ[0] + baseJ[1] * baseJ[1] + baseJ[2] * baseJ[2])
  const kMag = Math.sqrt(baseK[0] * baseK[0] + baseK[1] * baseK[1] + baseK[2] * baseK[2])
  
  if (iMag < 1e-10 || jMag < 1e-10 || kMag < 1e-10) {
    return [0, 0, 0]
  }
  
  const u = (dx * baseI[0] + dy * baseI[1] + dz * baseI[2]) / (iMag * iMag)
  const v = (dx * baseJ[0] + dy * baseJ[1] + dz * baseJ[2]) / (jMag * jMag)
  const w = (dx * baseK[0] + dy * baseK[1] + dz * baseK[2]) / (kMag * kMag)
  
  return [u, v, w]
}

