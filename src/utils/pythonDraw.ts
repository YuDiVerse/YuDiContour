import type { Vector, Point2D, Point3D } from '../types'
import type { FunctionImplementation } from './pythonFunctionRegistry'
import { toPoint2D, toPoint3D, validateColor } from './pythonValidation'

/**
 * Helper function to detect vector dimension from input
 */
function detectVectorDimension(value: unknown): 2 | 3 {
  // Handle regular JavaScript arrays
  if (Array.isArray(value)) {
    if (value.length === 2) return 2
    if (value.length === 3) return 3
    throw new Error(`Vector must have 2 or 3 components, got ${value.length}`)
  }
  
  // Handle numpy arrays from Pyodide
  if (value && typeof value === 'object') {
    const obj = value as any
    
    // Check length property
    if (typeof obj.length === 'number') {
      if (obj.length === 2) return 2
      if (obj.length === 3) return 3
      throw new Error(`Vector must have 2 or 3 components, got ${obj.length}`)
    }
    
    // Try toJs() to get array length
    if (typeof obj.toJs === 'function') {
      try {
        const jsArray = obj.toJs()
        if (Array.isArray(jsArray)) {
          if (jsArray.length === 2) return 2
          if (jsArray.length === 3) return 3
          throw new Error(`Vector must have 2 or 3 components, got ${jsArray.length}`)
        }
      } catch (e) {
        // Fall through to other methods
      }
    }
    
    // Try tolist()
    if (typeof obj.tolist === 'function') {
      try {
        const list = obj.tolist()
        if (Array.isArray(list)) {
          if (list.length === 2) return 2
          if (list.length === 3) return 3
          throw new Error(`Vector must have 2 or 3 components, got ${list.length}`)
        }
      } catch (e) {
        // Fall through
      }
    }
  }
  
  // Default to 2D if we can't determine
  return 2
}

/**
 * Implementation of draw(vector, color?) function
 * Supports both 2D and 3D vectors based on input dimension
 */
export const drawImplementation: FunctionImplementation = (args, _frameId, storeVector, _storeFunction, _storeParametricPlot, _storeImplicitPlot, _storeDeterminantFill) => {
  if (args.length < 1) {
    throw new Error('draw() requires at least 1 argument: vector')
  }
  
  const vectorArg = args[0]
  const colorArg = args.length > 1 ? args[1] : undefined
  
  try {
    // Debug: log what we're receiving
    console.log('[drawImplementation] Received args:', args.length, 'vectorArg type:', typeof vectorArg, 'isArray:', Array.isArray(vectorArg), 'has toJs:', vectorArg && typeof (vectorArg as any).toJs === 'function')
    
    // Detect vector dimension (2D or 3D)
    const dimension = detectVectorDimension(vectorArg)
    const color = validateColor(colorArg)
    
    let vector: Omit<Vector, 'id'>
    
    if (dimension === 3) {
      // 3D vector
      const endPoint = toPoint3D(vectorArg)
      vector = {
        start: [0, 0, 0] as Point3D,
        end: endPoint,
        color,
      }
    } else {
      // 2D vector
      const endPoint = toPoint2D(vectorArg)
      vector = {
        start: [0, 0] as Point2D,
        end: endPoint,
        color,
      }
    }
    
    storeVector(vector)
  } catch (error: any) {
    console.error('[drawImplementation] Error:', error)
    throw new Error(`draw() error: ${error.message}`)
  }
}

