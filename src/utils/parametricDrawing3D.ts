import * as THREE from 'three'
import type { CoordinateFrame, CameraState, ParametricPlot } from '../types'
import { frameToParent3D, parentToFrame3D } from './frameTransforms'
import { evaluateParametricExpression } from './expressionEvaluator'
import type { Point3D } from '../types'

/**
 * Transform a 3D point from frame coordinates to world coordinates
 * Recursively transforms through all parent frames for nested frames
 */
function frameToWorld3D(point: Point3D, frame: CoordinateFrame, allFrames: CoordinateFrame[]): Point3D {
  // If this frame has a parent, transform through the parent first
  if (frame.parentFrameId) {
    const parentFrame = allFrames.find(f => f.id === frame.parentFrameId)
    if (parentFrame) {
      // Transform point from this frame's coordinate system to parent's coordinate system
      // Step 1: Convert from this frame's coordinates to parent's world coordinates
      const parentWorldPoint = frameToParent3D(point, frame)
      
      // Step 2: Convert from parent's world coordinates to parent's frame coordinates
      const parentFramePoint = parentToFrame3D(parentWorldPoint, parentFrame)
      
      // Step 3: Recursively transform through parent
      return frameToWorld3D(parentFramePoint, parentFrame, allFrames)
    }
  }
  
  // No parent (or parent not found), transform directly to world coordinates
  return frameToParent3D(point, frame)
}

/**
 * Draw 3D parametric curves for a frame
 * @param scene Three.js scene
 * @param frame Coordinate frame containing parametric plots
 * @param _camera Camera state (unused, kept for API consistency)
 * @param allFrames All frames in the scene (for nested frame transformations)
 */
export function drawFrameParametricCurves3D(
  scene: THREE.Scene,
  frame: CoordinateFrame,
  _camera: CameraState,
  allFrames: CoordinateFrame[]
): void {
  if (!frame.parametricPlots || frame.parametricPlots.length === 0) {
    return
  }

  // Draw each 3D parametric curve
  frame.parametricPlots.forEach((plot: ParametricPlot) => {
    // Only render 3D curves
    if (!plot.is3D) {
      return
    }

    // Get points - use pre-computed points if available, otherwise evaluate expressions
    let points: Point3D[] = []
    
    if (plot.points && plot.points.length > 0) {
      // Use pre-computed points
      const firstPoint = plot.points[0]
      if (Array.isArray(firstPoint) && firstPoint.length === 3) {
        points = plot.points as Point3D[]
      }
    } else if (plot.xFunc && plot.yFunc && plot.zFunc) {
      // Evaluate expressions
      const numPoints = plot.numPoints || 200
      const tMin = plot.tMin
      const tMax = plot.tMax
      
      for (let i = 0; i <= numPoints; i++) {
        const t = tMin + (i / numPoints) * (tMax - tMin)
        try {
          const x = evaluateParametricExpression(plot.xFunc, t)
          const y = evaluateParametricExpression(plot.yFunc, t)
          const z = evaluateParametricExpression(plot.zFunc, t)
          if (isFinite(x) && isFinite(y) && isFinite(z)) {
            points.push([x, y, z])
          }
        } catch (e) {
          // Skip invalid points
          continue
        }
      }
    }
    
    if (points.length === 0) {
      return
    }

    // Convert points to world coordinates
    const worldPoints: THREE.Vector3[] = []
    for (const point of points) {
      if (Array.isArray(point) && point.length === 3) {
        const [x, y, z] = point as Point3D
        if (isFinite(x) && isFinite(y) && isFinite(z)) {
          // Transform from frame coordinates to world coordinates
          const worldPoint = frameToWorld3D([x, y, z], frame, allFrames)
          worldPoints.push(new THREE.Vector3(worldPoint[0], worldPoint[1], worldPoint[2]))
        }
      }
    }

    if (worldPoints.length < 2) {
      return // Need at least 2 points for a line
    }

    // Create geometry from points
    const geometry = new THREE.BufferGeometry().setFromPoints(worldPoints)

    // Create material with curve color
    const material = new THREE.LineBasicMaterial({
      color: plot.color || '#ff00ff',
      linewidth: 2,
      transparent: true,
      opacity: 0.9,
    })

    // Create line object
    const line = new THREE.Line(geometry, material)
    line.userData.isParametricCurve = true // Mark for cleanup

    // Add to scene
    scene.add(line)
  })
}

/**
 * Clean up 3D parametric curve objects from a scene
 * This should be called when frames are removed or updated
 */
export function cleanupParametricCurves3D(scene: THREE.Scene): void {
  // Remove all Line objects that are parametric curves
  const objectsToRemove: THREE.Object3D[] = []
  scene.traverse((object) => {
    if (object instanceof THREE.Line && object.userData.isParametricCurve) {
      objectsToRemove.push(object)
    }
  })

  objectsToRemove.forEach((obj) => {
    scene.remove(obj)
    if (obj instanceof THREE.Line) {
      obj.geometry.dispose()
      if (obj.material instanceof THREE.Material) {
        obj.material.dispose()
      }
    }
  })
}

