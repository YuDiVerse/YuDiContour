import type { Point3D, CoordinateFrame } from '../types'
import { normalize3D, scale3D, magnitude3D } from './vector3D'
import { getBaseVectors3D } from './modeCompatibility'

/**
 * Calculate base vectors when drawing inside a parent frame
 * Inherits baseJ and baseK from parent, scales baseJ to match baseI magnitude
 */
export function calculateBaseVectorsFromParent(
  baseIVector: Point3D,  // Vector in parent frame coordinates (user-defined)
  parentFrame: CoordinateFrame
): { baseI: Point3D, baseJ: Point3D, baseK: Point3D } {
  // baseI: Normalize the user-defined vector
  const baseI = normalize3D(baseIVector)
  const baseIMagnitude = magnitude3D(baseIVector)
  
  // baseJ: Inherit from parent's baseJ vector
  // Parent's baseJ is already perpendicular to parent's baseI in the parent's plane
  // Scale parent's baseJ to match the magnitude of the user-defined baseI
  const { j: parentBaseJ } = getBaseVectors3D(parentFrame)
  const baseJ = scale3D(normalize3D(parentBaseJ), baseIMagnitude)
  
  // baseK: Inherit from parent's baseK vector
  const baseK = parentFrame.baseK || [0, 0, 1]
  
  return { baseI, baseJ, baseK }
}

/**
 * Calculate base vectors when drawing in root space
 * Inherits baseJ and baseK from root frame's default vectors
 */
export function calculateBaseVectorsFromRoot(
  baseIVector: Point3D  // Vector in world coordinates (user-defined)
): { baseI: Point3D, baseJ: Point3D, baseK: Point3D } {
  // Root frame has default orthogonal base vectors:
  // baseI = [1, 0, 0] (X-axis)
  // baseJ = [0, 1, 0] (Y-axis, perpendicular to baseI in the ground plane)
  // baseK = [0, 0, 1] (Z-axis)
  
  // baseI: Normalize the user-defined vector
  const baseI = normalize3D(baseIVector)
  const baseIMagnitude = magnitude3D(baseIVector)
  
  // baseJ: Inherit from root's baseJ vector
  // Root's baseJ is already perpendicular to root's baseI in the ground plane
  // Scale root's baseJ to match the magnitude of the user-defined baseI
  const rootBaseJ: Point3D = [0, 1, 0]
  const baseJ = scale3D(normalize3D(rootBaseJ), baseIMagnitude)
  
  // baseK: Inherit from root's baseK vector
  const baseK: Point3D = [0, 0, 1]
  
  return { baseI, baseJ, baseK }
}

