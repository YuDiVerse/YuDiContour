import type { Point2D, Point3D } from '../types'

/**
 * Validate and convert a numpy array or list to Point2D
 */
export function toPoint2D(value: unknown): Point2D {
  console.log('[toPoint2D] Input:', value, 'type:', typeof value, 'isArray:', Array.isArray(value))
  
  // Handle regular JavaScript arrays
  if (Array.isArray(value)) {
    if (value.length !== 2) {
      throw new Error(`Vector must have exactly 2 components, got ${value.length}`)
    }
    if (value.length === 2 && typeof value[0] === 'number' && typeof value[1] === 'number') {
      console.log('[toPoint2D] Returning array:', [value[0], value[1]])
      return [value[0], value[1]]
    }
    if (value.length === 2) {
      // Try to parse as numbers
      const x = typeof value[0] === 'number' ? value[0] : parseFloat(String(value[0]))
      const y = typeof value[1] === 'number' ? value[1] : parseFloat(String(value[1]))
      if (!isNaN(x) && !isNaN(y)) {
        console.log('[toPoint2D] Returning parsed array:', [x, y])
        return [x, y]
      }
    }
  }
  
  // Handle numpy arrays from Pyodide
  // Pyodide numpy arrays have a toJs() method that converts to JavaScript array
  if (value && typeof value === 'object') {
    const obj = value as any
    console.log('[toPoint2D] Object properties:', Object.keys(obj), 'has toJs:', typeof obj.toJs === 'function', 'has tolist:', typeof obj.tolist === 'function', 'length:', obj.length)
    
    // Try toJs() first (Pyodide's recommended way)
    if (typeof obj.toJs === 'function') {
      try {
        console.log('[toPoint2D] Trying toJs()...')
        const jsArray = obj.toJs()
        console.log('[toPoint2D] toJs() result:', jsArray, 'type:', typeof jsArray, 'isArray:', Array.isArray(jsArray))
        if (Array.isArray(jsArray) && jsArray.length === 2) {
          const x = typeof jsArray[0] === 'number' ? jsArray[0] : parseFloat(String(jsArray[0]))
          const y = typeof jsArray[1] === 'number' ? jsArray[1] : parseFloat(String(jsArray[1]))
          if (!isNaN(x) && !isNaN(y)) {
            console.log('[toPoint2D] Returning from toJs():', [x, y])
            return [x, y]
          }
        }
      } catch (e) {
        console.error('[toPoint2D] toJs() error:', e)
      }
    }
    
    // Try tolist() as fallback
    if (typeof obj.tolist === 'function') {
      try {
        console.log('[toPoint2D] Trying tolist()...')
        const list = obj.tolist()
        console.log('[toPoint2D] tolist() result:', list, 'type:', typeof list, 'isArray:', Array.isArray(list))
        if (Array.isArray(list) && list.length === 2) {
          const x = typeof list[0] === 'number' ? list[0] : parseFloat(String(list[0]))
          const y = typeof list[1] === 'number' ? list[1] : parseFloat(String(list[1]))
          if (!isNaN(x) && !isNaN(y)) {
            console.log('[toPoint2D] Returning from tolist():', [x, y])
            return [x, y]
          }
        }
      } catch (e) {
        console.error('[toPoint2D] tolist() error:', e)
      }
    }
    
    // Try to access as array-like (has length and numeric indices)
    if (typeof obj.length === 'number' && obj.length === 2) {
      try {
        const x = typeof obj[0] === 'number' ? obj[0] : parseFloat(String(obj[0]))
        const y = typeof obj[1] === 'number' ? obj[1] : parseFloat(String(obj[1]))
        if (!isNaN(x) && !isNaN(y)) {
          console.log('[toPoint2D] Returning from array-like access:', [x, y])
          return [x, y]
        }
      } catch (e) {
        console.error('[toPoint2D] Array-like access error:', e)
      }
    }
    
    // Try iterator protocol (for Pyodide arrays)
    if (typeof obj[Symbol.iterator] === 'function') {
      try {
        console.log('[toPoint2D] Trying iterator...')
        const iterator = obj[Symbol.iterator]()
        const first = iterator.next()
        const second = iterator.next()
        if (!first.done && !second.done) {
          const x = typeof first.value === 'number' ? first.value : parseFloat(String(first.value))
          const y = typeof second.value === 'number' ? second.value : parseFloat(String(second.value))
          if (!isNaN(x) && !isNaN(y)) {
            console.log('[toPoint2D] Returning from iterator:', [x, y])
            return [x, y]
          }
        }
      } catch (e) {
        console.error('[toPoint2D] Iterator error:', e)
      }
    }
  }
  
  throw new Error(`Cannot convert value to Point2D: ${value}`)
}

/**
 * Validate and convert a numpy array or list to Point3D
 */
export function toPoint3D(value: unknown): Point3D {
  console.log('[toPoint3D] Input:', value, 'type:', typeof value, 'isArray:', Array.isArray(value))
  
  // Handle regular JavaScript arrays
  if (Array.isArray(value)) {
    if (value.length !== 3) {
      throw new Error(`Vector must have exactly 3 components, got ${value.length}`)
    }
    if (value.length === 3 && typeof value[0] === 'number' && typeof value[1] === 'number' && typeof value[2] === 'number') {
      console.log('[toPoint3D] Returning array:', [value[0], value[1], value[2]])
      return [value[0], value[1], value[2]]
    }
    if (value.length === 3) {
      // Try to parse as numbers
      const x = typeof value[0] === 'number' ? value[0] : parseFloat(String(value[0]))
      const y = typeof value[1] === 'number' ? value[1] : parseFloat(String(value[1]))
      const z = typeof value[2] === 'number' ? value[2] : parseFloat(String(value[2]))
      if (!isNaN(x) && !isNaN(y) && !isNaN(z)) {
        console.log('[toPoint3D] Returning parsed array:', [x, y, z])
        return [x, y, z]
      }
    }
  }
  
  // Handle numpy arrays from Pyodide
  // Pyodide numpy arrays have a toJs() method that converts to JavaScript array
  if (value && typeof value === 'object') {
    const obj = value as any
    console.log('[toPoint3D] Object properties:', Object.keys(obj), 'has toJs:', typeof obj.toJs === 'function', 'has tolist:', typeof obj.tolist === 'function', 'length:', obj.length)
    
    // Try toJs() first (Pyodide's recommended way)
    if (typeof obj.toJs === 'function') {
      try {
        console.log('[toPoint3D] Trying toJs()...')
        const jsArray = obj.toJs()
        console.log('[toPoint3D] toJs() result:', jsArray, 'type:', typeof jsArray, 'isArray:', Array.isArray(jsArray))
        if (Array.isArray(jsArray) && jsArray.length === 3) {
          const x = typeof jsArray[0] === 'number' ? jsArray[0] : parseFloat(String(jsArray[0]))
          const y = typeof jsArray[1] === 'number' ? jsArray[1] : parseFloat(String(jsArray[1]))
          const z = typeof jsArray[2] === 'number' ? jsArray[2] : parseFloat(String(jsArray[2]))
          if (!isNaN(x) && !isNaN(y) && !isNaN(z)) {
            console.log('[toPoint3D] Returning from toJs():', [x, y, z])
            return [x, y, z]
          }
        }
      } catch (e) {
        console.error('[toPoint3D] toJs() error:', e)
      }
    }
    
    // Try tolist() as fallback
    if (typeof obj.tolist === 'function') {
      try {
        console.log('[toPoint3D] Trying tolist()...')
        const list = obj.tolist()
        console.log('[toPoint3D] tolist() result:', list, 'type:', typeof list, 'isArray:', Array.isArray(list))
        if (Array.isArray(list) && list.length === 3) {
          const x = typeof list[0] === 'number' ? list[0] : parseFloat(String(list[0]))
          const y = typeof list[1] === 'number' ? list[1] : parseFloat(String(list[1]))
          const z = typeof list[2] === 'number' ? list[2] : parseFloat(String(list[2]))
          if (!isNaN(x) && !isNaN(y) && !isNaN(z)) {
            console.log('[toPoint3D] Returning from tolist():', [x, y, z])
            return [x, y, z]
          }
        }
      } catch (e) {
        console.error('[toPoint3D] tolist() error:', e)
      }
    }
    
    // Try to access as array-like (has length and numeric indices)
    if (typeof obj.length === 'number' && obj.length === 3) {
      try {
        const x = typeof obj[0] === 'number' ? obj[0] : parseFloat(String(obj[0]))
        const y = typeof obj[1] === 'number' ? obj[1] : parseFloat(String(obj[1]))
        const z = typeof obj[2] === 'number' ? obj[2] : parseFloat(String(obj[2]))
        if (!isNaN(x) && !isNaN(y) && !isNaN(z)) {
          console.log('[toPoint3D] Returning from array-like access:', [x, y, z])
          return [x, y, z]
        }
      } catch (e) {
        console.error('[toPoint3D] Array-like access error:', e)
      }
    }
    
    // Try iterator protocol (for Pyodide arrays)
    if (typeof obj[Symbol.iterator] === 'function') {
      try {
        console.log('[toPoint3D] Trying iterator...')
        const iterator = obj[Symbol.iterator]()
        const first = iterator.next()
        const second = iterator.next()
        const third = iterator.next()
        if (!first.done && !second.done && !third.done) {
          const x = typeof first.value === 'number' ? first.value : parseFloat(String(first.value))
          const y = typeof second.value === 'number' ? second.value : parseFloat(String(second.value))
          const z = typeof third.value === 'number' ? third.value : parseFloat(String(third.value))
          if (!isNaN(x) && !isNaN(y) && !isNaN(z)) {
            console.log('[toPoint3D] Returning from iterator:', [x, y, z])
            return [x, y, z]
          }
        }
      } catch (e) {
        console.error('[toPoint3D] Iterator error:', e)
      }
    }
  }
  
  throw new Error(`Cannot convert value to Point3D: ${value}`)
}

/**
 * Validate and convert a color value to a hex color string
 */
export function validateColor(color: unknown): string {
  if (color === undefined || color === null) {
    return '#3b82f6' // Default blue color
  }
  
  if (typeof color === 'string') {
    // Check if it's a valid hex color
    if (/^#[0-9A-Fa-f]{6}$/.test(color)) {
      return color
    }
    // Try to parse as hex (add # if missing)
    if (/^[0-9A-Fa-f]{6}$/.test(color)) {
      return `#${color}`
    }
  }
  
  // If color is not valid, use default
  console.warn(`Invalid color value: ${color}, using default color`)
  return '#3b82f6'
}

/**
 * Check if an object is a Python callable (lambda/function)
 */
export function isCallable(value: unknown): boolean {
  if (typeof value === 'function') {
    return true
  }
  if (value && typeof value === 'object') {
    const obj = value as any
    // Pyodide callables have __call__ method
    return typeof obj.__call__ === 'function'
  }
  return false
}

/**
 * Validate and convert a numpy array or list to a 2x2 matrix
 * Returns the matrix as a 2D array and extracts column vectors
 */
export function toMatrix2D(value: unknown): { matrix: number[][], vector1: Point2D, vector2: Point2D } {
  let matrix: number[][]
  
  // Handle regular JavaScript arrays
  if (Array.isArray(value)) {
    if (value.length !== 2) {
      throw new Error(`Matrix must have exactly 2 rows, got ${value.length}`)
    }
    matrix = []
    for (let i = 0; i < 2; i++) {
      if (!Array.isArray(value[i]) || value[i].length !== 2) {
        throw new Error(`Matrix row ${i} must have exactly 2 columns, got ${value[i]?.length || 0}`)
      }
      const row: number[] = []
      for (let j = 0; j < 2; j++) {
        const num = typeof value[i][j] === 'number' ? value[i][j] : parseFloat(String(value[i][j]))
        if (isNaN(num)) {
          throw new Error(`Matrix element [${i}][${j}] must be a number, got ${value[i][j]}`)
        }
        row.push(num)
      }
      matrix.push(row)
    }
  } else if (value && typeof value === 'object') {
    const obj = value as any
    
    // Try toJs() first (Pyodide's recommended way)
    if (typeof obj.toJs === 'function') {
      try {
        const jsArray = obj.toJs()
        if (Array.isArray(jsArray) && jsArray.length === 2) {
          return toMatrix2D(jsArray) // Recursively process the converted array
        }
      } catch (e) {
        console.error('[toMatrix2D] toJs() error:', e)
      }
    }
    
    // Try tolist() as fallback
    if (typeof obj.tolist === 'function') {
      try {
        const list = obj.tolist()
        if (Array.isArray(list) && list.length === 2) {
          return toMatrix2D(list) // Recursively process the converted array
        }
      } catch (e) {
        console.error('[toMatrix2D] tolist() error:', e)
      }
    }
    
    // Try array-like access (numpy arrays)
    if (typeof obj.length === 'number' && obj.length === 2) {
      try {
        const rows: number[][] = []
        for (let i = 0; i < 2; i++) {
          const row = obj[i]
          if (!row || typeof row.length !== 'number' || row.length !== 2) {
            throw new Error(`Matrix row ${i} must have exactly 2 columns`)
          }
          const rowArray: number[] = []
          for (let j = 0; j < 2; j++) {
            const num = typeof row[j] === 'number' ? row[j] : parseFloat(String(row[j]))
            if (isNaN(num)) {
              throw new Error(`Matrix element [${i}][${j}] must be a number`)
            }
            rowArray.push(num)
          }
          rows.push(rowArray)
        }
        matrix = rows
      } catch (e) {
        throw new Error(`Cannot convert value to 2x2 matrix: ${e}`)
      }
    } else {
      throw new Error(`Cannot convert value to 2x2 matrix: ${value}`)
    }
  } else {
    throw new Error(`Cannot convert value to 2x2 matrix: ${value}`)
  }
  
  // Extract column vectors
  const vector1: Point2D = [matrix[0][0], matrix[1][0]]
  const vector2: Point2D = [matrix[0][1], matrix[1][1]]
  
  return { matrix, vector1, vector2 }
}

/**
 * Validate and convert a numpy array or list to a 3x3 matrix
 * Returns the matrix as a 2D array and extracts column vectors
 */
export function toMatrix3D(value: unknown): { matrix: number[][], vector1: Point3D, vector2: Point3D, vector3: Point3D } {
  let matrix: number[][]
  
  // Handle regular JavaScript arrays
  if (Array.isArray(value)) {
    if (value.length !== 3) {
      throw new Error(`Matrix must have exactly 3 rows, got ${value.length}`)
    }
    matrix = []
    for (let i = 0; i < 3; i++) {
      if (!Array.isArray(value[i]) || value[i].length !== 3) {
        throw new Error(`Matrix row ${i} must have exactly 3 columns, got ${value[i]?.length || 0}`)
      }
      const row: number[] = []
      for (let j = 0; j < 3; j++) {
        const num = typeof value[i][j] === 'number' ? value[i][j] : parseFloat(String(value[i][j]))
        if (isNaN(num)) {
          throw new Error(`Matrix element [${i}][${j}] must be a number, got ${value[i][j]}`)
        }
        row.push(num)
      }
      matrix.push(row)
    }
  } else if (value && typeof value === 'object') {
    const obj = value as any
    
    // Try toJs() first (Pyodide's recommended way)
    if (typeof obj.toJs === 'function') {
      try {
        const jsArray = obj.toJs()
        if (Array.isArray(jsArray) && jsArray.length === 3) {
          return toMatrix3D(jsArray) // Recursively process the converted array
        }
      } catch (e) {
        console.error('[toMatrix3D] toJs() error:', e)
      }
    }
    
    // Try tolist() as fallback
    if (typeof obj.tolist === 'function') {
      try {
        const list = obj.tolist()
        if (Array.isArray(list) && list.length === 3) {
          return toMatrix3D(list) // Recursively process the converted array
        }
      } catch (e) {
        console.error('[toMatrix3D] tolist() error:', e)
      }
    }
    
    // Try array-like access (numpy arrays)
    if (typeof obj.length === 'number' && obj.length === 3) {
      try {
        const rows: number[][] = []
        for (let i = 0; i < 3; i++) {
          const row = obj[i]
          if (!row || typeof row.length !== 'number' || row.length !== 3) {
            throw new Error(`Matrix row ${i} must have exactly 3 columns`)
          }
          const rowArray: number[] = []
          for (let j = 0; j < 3; j++) {
            const num = typeof row[j] === 'number' ? row[j] : parseFloat(String(row[j]))
            if (isNaN(num)) {
              throw new Error(`Matrix element [${i}][${j}] must be a number`)
            }
            rowArray.push(num)
          }
          rows.push(rowArray)
        }
        matrix = rows
      } catch (e) {
        throw new Error(`Cannot convert value to 3x3 matrix: ${e}`)
      }
    } else {
      throw new Error(`Cannot convert value to 3x3 matrix: ${value}`)
    }
  } else {
    throw new Error(`Cannot convert value to 3x3 matrix: ${value}`)
  }
  
  // Extract column vectors
  const vector1: Point3D = [matrix[0][0], matrix[1][0], matrix[2][0]]
  const vector2: Point3D = [matrix[0][1], matrix[1][1], matrix[2][1]]
  const vector3: Point3D = [matrix[0][2], matrix[1][2], matrix[2][2]]
  
  return { matrix, vector1, vector2, vector3 }
}

/**
 * Calculate 2x2 matrix determinant
 */
export function calculateDeterminant2D(matrix: number[][]): number {
  return matrix[0][0] * matrix[1][1] - matrix[0][1] * matrix[1][0]
}

/**
 * Calculate 3x3 matrix determinant using Sarrus' rule
 */
export function calculateDeterminant3D(matrix: number[][]): number {
  // Sarrus' rule: det = a11(a22a33 - a23a32) - a12(a21a33 - a23a31) + a13(a21a32 - a22a31)
  const a11 = matrix[0][0]
  const a12 = matrix[0][1]
  const a13 = matrix[0][2]
  const a21 = matrix[1][0]
  const a22 = matrix[1][1]
  const a23 = matrix[1][2]
  const a31 = matrix[2][0]
  const a32 = matrix[2][1]
  const a33 = matrix[2][2]
  
  return a11 * (a22 * a33 - a23 * a32) - a12 * (a21 * a33 - a23 * a31) + a13 * (a21 * a32 - a22 * a31)
}

