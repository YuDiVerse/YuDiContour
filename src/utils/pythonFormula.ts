import type { FormulaLabel, Point2D, Point3D } from '../types'
import type { FunctionImplementation } from './pythonFunctionRegistry'
import { toPoint2D, toPoint3D, validateColor } from './pythonValidation'

/**
 * Implementation of show_formula(formula, location, color?, size?) function
 * 
 * Renders a LaTeX formula at a specific position in the frame coordinate system.
 * The formula position is relative to the frame, and font size adjusts based on
 * both main grid zoom and frame zoom levels.
 * 
 * @param formula - LaTeX string expression - e.g., r'\frac{a}{b}', r'x^2 + y^2 = r^2'
 * @param location - Position as [x, y] for 2D or [x, y, z] for 3D in frame coordinate system
 * @param color - Optional color string (default: text primary color '#ffffff')
 * @param size - Optional base font size in pixels (default: 12px, will be adjusted by zoom levels)
 * 
 * Examples:
 *   show_formula(r'x^2 + y^2 = r^2', [0, 0])
 *   show_formula(r'\frac{a}{b}', [2, 2], color='#ff0000')
 *   show_formula(r'\alpha + \beta = \gamma', [0, 0, 1], size=20)
 *   show_formula(r'\int_{0}^{1} x^2 dx = \frac{1}{3}', [0, -2], color='#00ff00', size=18)
 */
export const showFormulaImplementation: FunctionImplementation = (
  args,
  _frameId,
  _storeVector,
  _storeFunction,
  _storeParametricPlot,
  _storeImplicitPlot,
  _storeSurfacePlot,
  _storeImplicitSurface3D,
  _storeDeterminantFill,
  storeFormula
) => {
  if (!storeFormula) {
    throw new Error('show_formula() requires formula storage callback')
  }

  if (args.length < 2) {
    throw new Error('show_formula() requires at least 2 arguments: formula, location')
  }

  const formulaArg = args[0]
  const locationArg = args[1]
  // Handle None/null from Python - treat as undefined
  const colorArg = args.length > 2 && args[2] !== null && args[2] !== undefined ? args[2] : undefined
  const sizeArg = args.length > 3 && args[3] !== null && args[3] !== undefined ? args[3] : undefined

  // Validate formula is a string
  if (typeof formulaArg !== 'string') {
    throw new Error(`show_formula() formula must be a string, got ${typeof formulaArg}`)
  }

  // Convert location to Point2D or Point3D
  let position: Point2D | Point3D
  
  // Try to parse as 3D first (3 coordinates)
  try {
    position = toPoint3D(locationArg)
  } catch {
    // Not 3D, try 2D
    try {
      position = toPoint2D(locationArg)
    } catch {
      throw new Error(`show_formula() location must be [x, y] or [x, y, z], got ${locationArg}`)
    }
  }

  // Default color is white (suitable for dark backgrounds)
  const defaultColor = '#ffffff'
  const color = colorArg !== undefined && colorArg !== null ? validateColor(colorArg) : defaultColor

  // Default size is 2px (will be adjusted by zoom levels)
  let size: number | undefined
  if (sizeArg !== undefined) {
    if (typeof sizeArg === 'number') {
      size = sizeArg
    } else if (typeof sizeArg === 'string') {
      size = parseFloat(sizeArg)
      if (isNaN(size)) {
        throw new Error(`show_formula() size must be a number, got ${sizeArg}`)
      }
    } else {
      throw new Error(`show_formula() size must be a number, got ${typeof sizeArg}`)
    }
    if (size <= 0) {
      throw new Error(`show_formula() size must be positive, got ${size}`)
    }
  }

  const formulaLabel: Omit<FormulaLabel, 'id'> = {
    formula: formulaArg,
    position,
    color,
    size,
  }

  storeFormula(formulaLabel)
}

