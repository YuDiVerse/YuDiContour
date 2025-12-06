import type { DeterminantFill } from '../types'
import type { FunctionImplementation } from './pythonFunctionRegistry'
import { 
  toMatrix2D, 
  toMatrix3D, 
  validateColor,
  calculateDeterminant2D,
  calculateDeterminant3D
} from './pythonValidation'

/**
 * Implementation of fill_determinant(matrix, color?) function
 * 
 * Fills the parallelogram (2x2) or parallelepiped (3x3) formed by matrix column vectors
 * to visualize the geometric interpretation of a matrix determinant.
 * 
 * @param matrix - 2x2 or 3x3 numpy array - e.g., np.array([[1, 2], [3, 4]]) or np.array([[1, 0, 0], [0, 1, 0], [0, 0, 1]])
 * @param color - Optional color string (default: semi-transparent blue '#3b82f680')
 * 
 * For 2x2 matrices, the parallelogram is formed by:
 * - Origin (0, 0) in frame coordinates
 * - vector1 endpoint (first column)
 * - vector1 + vector2 endpoint
 * - vector2 endpoint (second column)
 * 
 * For 3x3 matrices, the parallelepiped is formed by:
 * - Origin (0, 0, 0) in frame coordinates
 * - 8 vertices formed by combinations of the three column vectors
 * 
 * Examples:
 *   fill_determinant(np.array([[1, 0], [0, 1]]))  # 2x2 unit square
 *   fill_determinant(np.array([[3, 0], [0, 2]]), color='#ff000080')  # 2x2 rectangle
 *   fill_determinant(np.array([[1, 0, 0], [0, 1, 0], [0, 0, 1]]))  # 3x3 unit cube
 */
export const fillDeterminantImplementation: FunctionImplementation = (
  args,
  _frameId,
  _storeVector,
  _storeFunction,
  _storeParametricPlot,
  _storeImplicitPlot,
  _storeSurfacePlot,
  _storeImplicitSurface3D,
  storeDeterminantFill
) => {
  if (!storeDeterminantFill) {
    throw new Error('fill_determinant() requires determinant fill storage callback')
  }

  if (args.length < 1) {
    throw new Error('fill_determinant() requires at least 1 argument: matrix')
  }

  const matrixArg = args[0]
  const colorArg = args.length > 1 ? args[1] : undefined

  // Default color is semi-transparent blue
  const defaultColor = '#3b82f680' // Blue with ~50% opacity
  const color = colorArg ? validateColor(colorArg) : defaultColor

  // If color doesn't have alpha, add it (default to 80 = ~50% opacity)
  let finalColor = color
  if (color.length === 7) {
    // Hex color without alpha, add alpha
    finalColor = color + '80'
  }

  // Try to parse as 2x2 matrix first
  try {
    const { matrix, vector1, vector2 } = toMatrix2D(matrixArg)
    const determinant = calculateDeterminant2D(matrix)
    
    const determinantFill: Omit<DeterminantFill, 'id'> = {
      vector1,
      vector2,
      dimension: 2,
      color: finalColor,
      determinant,
    }
    
    storeDeterminantFill(determinantFill)
    return
  } catch (e) {
    // Not a 2x2 matrix, try 3x3
  }

  // Try to parse as 3x3 matrix
  try {
    const { matrix, vector1, vector2, vector3 } = toMatrix3D(matrixArg)
    const determinant = calculateDeterminant3D(matrix)
    
    const determinantFill: Omit<DeterminantFill, 'id'> = {
      vector1,
      vector2,
      vector3,
      dimension: 3,
      color: finalColor,
      determinant,
    }
    
    storeDeterminantFill(determinantFill)
    return
  } catch (e) {
    // Not a 3x3 matrix either
  }

  // If we get here, the matrix is not 2x2 or 3x3
  throw new Error('fill_determinant() requires a 2x2 or 3x3 matrix')
}

