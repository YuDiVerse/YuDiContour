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
    // We'll track discontinuities by inserting null markers
    let points: (Point3D | null)[] = []
    
    if (plot.points && plot.points.length > 0) {
      // Use pre-computed points - check for discontinuities
      const firstPoint = plot.points[0]
      if (Array.isArray(firstPoint) && firstPoint.length === 3) {
        const rawPoints = plot.points as Point3D[]
        let lastValidPoint: Point3D | null = null
        
        for (const point of rawPoints) {
          if (!isFinite(point[0]) || !isFinite(point[1]) || !isFinite(point[2])) {
            // Invalid point - mark discontinuity
            points.push(null)
            lastValidPoint = null
          } else {
            // Check for discontinuity by comparing with last valid point
            // Use the same detection logic as expression-based evaluation
            if (lastValidPoint !== null) {
              const dx = Math.abs(point[0] - lastValidPoint[0])
              const dy = Math.abs(point[1] - lastValidPoint[1])
              const dz = Math.abs(point[2] - lastValidPoint[2])
              const distance = Math.sqrt(dx * dx + dy * dy + dz * dz)
              
              // Check for very large individual component changes (catches tan(t) type discontinuities)
              const maxComponentChange = Math.max(dx, dy, dz)
              const avgMagnitude = (
                Math.abs(point[0]) + Math.abs(point[1]) + Math.abs(point[2]) +
                Math.abs(lastValidPoint[0]) + Math.abs(lastValidPoint[1]) + Math.abs(lastValidPoint[2])
              ) / 6
              
              // Estimate expected distance (assuming uniform parameter spacing)
              // For pre-computed points, we don't have tStep, so use a reasonable estimate
              const estimatedStep = distance / (points.length > 0 ? points.length : 1)
              const expectedDistance = avgMagnitude * estimatedStep * 2
              
              // Check for sign changes with significant magnitude in ANY dimension
              const signChanges = [
                Math.sign(point[0]) !== Math.sign(lastValidPoint[0]) && dx > 2,
                Math.sign(point[1]) !== Math.sign(lastValidPoint[1]) && dy > 2,
                Math.sign(point[2]) !== Math.sign(lastValidPoint[2]) && dz > 2
              ]
              const hasSignChange = signChanges.some(Boolean)
              
              // Discontinuity if:
              // 1. Distance is much larger than expected
              // 2. Any component has a very large change relative to its magnitude
              // 3. Sign change with significant magnitude in any dimension
              if (
                (distance > expectedDistance * 5 && distance > 0.5) ||
                (maxComponentChange > avgMagnitude * 5 && maxComponentChange > 1) ||
                (hasSignChange && distance > 1)
              ) {
                points.push(null) // Mark discontinuity
                lastValidPoint = null
              }
            }
            
            points.push(point)
            lastValidPoint = point
          }
        }
      }
    } else if (plot.xFunc && plot.yFunc && plot.zFunc) {
      // Evaluate expressions with discontinuity detection
      const numPoints = plot.numPoints || 200
      const tMin = plot.tMin
      const tMax = plot.tMax
      
      let lastValidPoint: Point3D | null = null
      
      for (let i = 0; i <= numPoints; i++) {
        const t = tMin + (i / numPoints) * (tMax - tMin)
        try {
          const x = evaluateParametricExpression(plot.xFunc, t)
          const y = evaluateParametricExpression(plot.yFunc, t)
          const z = evaluateParametricExpression(plot.zFunc, t)
          
          if (isFinite(x) && isFinite(y) && isFinite(z)) {
            const currentPoint: Point3D = [x, y, z]
            
            // Check for discontinuity: if we have a last valid point, check for large jumps
            // Check ALL three dimensions (x, y, z) for discontinuities
            if (lastValidPoint !== null) {
              const dx = Math.abs(x - lastValidPoint[0])
              const dy = Math.abs(y - lastValidPoint[1])
              const dz = Math.abs(z - lastValidPoint[2])
              const distance = Math.sqrt(dx * dx + dy * dy + dz * dz)
              
              // Check for very large individual component changes (catches tan(t) type discontinuities)
              const maxComponentChange = Math.max(dx, dy, dz)
              const avgMagnitude = (
                Math.abs(x) + Math.abs(y) + Math.abs(z) +
                Math.abs(lastValidPoint[0]) + Math.abs(lastValidPoint[1]) + Math.abs(lastValidPoint[2])
              ) / 6
              
              // Estimate expected distance based on parameter step
              const tStep = (tMax - tMin) / numPoints
              const expectedDistance = avgMagnitude * tStep * 2 // More aggressive threshold
              
              // Check for sign changes with significant magnitude in ANY dimension
              // This catches tan(t) where any component jumps from -inf to +inf
              // More aggressive: check for sign changes with smaller thresholds
              const signChanges = [
                Math.sign(x) !== Math.sign(lastValidPoint[0]) && dx > 2,
                Math.sign(y) !== Math.sign(lastValidPoint[1]) && dy > 2,
                Math.sign(z) !== Math.sign(lastValidPoint[2]) && dz > 2
              ]
              const hasSignChange = signChanges.some(Boolean)
              
              // Discontinuity if:
              // 1. Distance is much larger than expected (more aggressive: 5x instead of 10x)
              // 2. Any component has a very large change relative to its magnitude (more aggressive: 5x instead of 10x)
              // 3. Sign change with significant magnitude in any dimension (more aggressive)
              // Note: We DON'T filter out large values - we want to show them, just not connect across discontinuities
              if (
                (distance > expectedDistance * 5 && distance > 0.5) ||
                (maxComponentChange > avgMagnitude * 5 && maxComponentChange > 1) ||
                (hasSignChange && distance > 1)
              ) {
                // Discontinuity detected - insert null marker to break the curve
                points.push(null)
                lastValidPoint = null
              }
            }
            
            points.push(currentPoint)
            lastValidPoint = currentPoint
          } else {
            // Invalid point - mark discontinuity
            points.push(null)
            lastValidPoint = null
          }
        } catch (e) {
          // Skip invalid points - mark discontinuity
          points.push(null)
          lastValidPoint = null
          continue
        }
      }
    }
    
    if (points.length === 0) {
      return
    }

    // Convert points to world coordinates and split into segments at discontinuities
    const segments: THREE.Vector3[][] = []
    let currentSegment: THREE.Vector3[] = []
    
    for (const point of points) {
      if (point === null) {
        // Discontinuity marker - finish current segment and start new one
        if (currentSegment.length >= 2) {
          segments.push(currentSegment)
        }
        currentSegment = []
      } else {
        // Valid point - transform to world coordinates and add to current segment
        const [x, y, z] = point
        if (isFinite(x) && isFinite(y) && isFinite(z)) {
          const worldPoint = frameToWorld3D([x, y, z], frame, allFrames)
          currentSegment.push(new THREE.Vector3(worldPoint[0], worldPoint[1], worldPoint[2]))
        }
      }
    }
    
    // Add the last segment if it has enough points
    if (currentSegment.length >= 2) {
      segments.push(currentSegment)
    }
    
    if (segments.length === 0) {
      return // No valid segments
    }
    
    // Create material with curve color
    const material = new THREE.LineBasicMaterial({
      color: plot.color || '#ff00ff',
      linewidth: 2,
      transparent: true,
      opacity: 0.9,
    })
    
    // Create a line segment for each continuous part
    segments.forEach((segmentPoints) => {
      const geometry = new THREE.BufferGeometry().setFromPoints(segmentPoints)
      const line = new THREE.Line(geometry, material.clone())
      line.userData.isParametricCurve = true // Mark for cleanup
      scene.add(line)
    })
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

