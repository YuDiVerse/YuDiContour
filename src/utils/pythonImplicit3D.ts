import type { FunctionImplementation } from './pythonFunctionRegistry'
import { validateColor, isCallable } from './pythonValidation'

/**
 * Implementation of plot_implicit_3d(formula, x_min, x_max, y_min, y_max, z_min, z_max, color?, resolution?) function
 * Supports both string expressions and callable functions (lambdas) for formula
 * For callables, we store a special marker and the callable will be evaluated in Python
 */
export const plotImplicit3DImplementation: FunctionImplementation = (
  args,
  _frameId,
  _storeVector,
  _storeFunction,
  _storeParametricPlot,
  _storeImplicitPlot,
  _storeSurfacePlot,
  storeImplicitSurface3D,
  _storeDeterminantFill
) => {
  if (!storeImplicitSurface3D) {
    throw new Error('plot_implicit_3d() requires implicit surface 3D storage callback')
  }

  if (args.length < 7) {
    throw new Error('plot_implicit_3d() requires at least 7 arguments: formula, x_min, x_max, y_min, y_max, z_min, z_max')
  }

  const formulaArg = args[0]
  const xMinArg = args[1]
  const xMaxArg = args[2]
  const yMinArg = args[3]
  const yMaxArg = args[4]
  const zMinArg = args[5]
  const zMaxArg = args[6]
  
  // Handle optional arguments: color and resolution
  // Positional argument order: formula, x_min, x_max, y_min, y_max, z_min, z_max, [color], [resolution]
  // If 8 arguments: args[7] could be color (string) or resolution (number)
  // If 9 arguments: args[7] is color, args[8] is resolution
  let colorArg: unknown = undefined
  let resolutionArg: unknown = undefined
  
  if (args.length > 7) {
    const arg7 = args[7]
    if (args.length > 8) {
      // Both optional args provided positionally
      // args[7] should be color, args[8] should be resolution
      colorArg = arg7
      resolutionArg = args[8]
    } else {
      // Only one optional arg provided
      // If it's a string, it's color
      // If it's a number in reasonable range (2-100), it's likely resolution
      // Otherwise, treat as color (will fail validation and use default)
      if (typeof arg7 === 'string') {
        colorArg = arg7
      } else if (typeof arg7 === 'number' && arg7 >= 2 && arg7 <= 100) {
        // Likely a resolution value (reasonable range for grid resolution)
        resolutionArg = arg7
      } else {
        // Treat as color (will fail validation and use default)
        colorArg = arg7
      }
    }
  }

  // Validate formula - should be a string (Python wrapper should have converted callables)
  let formulaString: string
  if (typeof formulaArg === 'string') {
    formulaString = formulaArg
  } else if (isCallable(formulaArg)) {
    // If we still receive a callable, the Python wrapper didn't convert it
    // This shouldn't happen, but handle it gracefully
    console.warn('[plotImplicit3DImplementation] Received callable for formula, Python wrapper should have converted it')
    const obj = formulaArg as any
    if (obj.toString && typeof obj.toString === 'function') {
      try {
        formulaString = obj.toString()
        // If it's just a generic function representation, we can't use it
        if (formulaString.includes('<function') || formulaString.includes('<lambda')) {
          throw new Error(
            'plot_implicit_3d() callable functions must be converted to string expressions by the Python wrapper. Please use a string expression like "x**2 + y**2 + z**2 - 1" instead of lambda x, y, z: x**2 + y**2 + z**2 - 1'
          )
        }
      } catch (e) {
        throw new Error(
          'plot_implicit_3d() formula callable functions cannot be automatically converted. Please use a string expression like "x**2 + y**2 + z**2 - 1" instead of lambda x, y, z: x**2 + y**2 + z**2 - 1',
          { cause: e }
        )
      }
    } else {
      throw new Error('plot_implicit_3d() formula callable functions cannot be automatically converted. Please use a string expression instead.')
    }
  } else {
    throw new Error('plot_implicit_3d() formula must be a string expression or callable function')
  }

  // Validate bounds
  if (typeof xMinArg !== 'number' || !isFinite(xMinArg)) {
    throw new Error('plot_implicit_3d() x_min must be a finite number')
  }
  if (typeof xMaxArg !== 'number' || !isFinite(xMaxArg)) {
    throw new Error('plot_implicit_3d() x_max must be a finite number')
  }
  if (typeof yMinArg !== 'number' || !isFinite(yMinArg)) {
    throw new Error('plot_implicit_3d() y_min must be a finite number')
  }
  if (typeof yMaxArg !== 'number' || !isFinite(yMaxArg)) {
    throw new Error('plot_implicit_3d() y_max must be a finite number')
  }
  if (typeof zMinArg !== 'number' || !isFinite(zMinArg)) {
    throw new Error('plot_implicit_3d() z_min must be a finite number')
  }
  if (typeof zMaxArg !== 'number' || !isFinite(zMaxArg)) {
    throw new Error('plot_implicit_3d() z_max must be a finite number')
  }

  if (xMinArg >= xMaxArg) {
    throw new Error('plot_implicit_3d() x_min must be less than x_max')
  }
  if (yMinArg >= yMaxArg) {
    throw new Error('plot_implicit_3d() y_min must be less than y_max')
  }
  if (zMinArg >= zMaxArg) {
    throw new Error('plot_implicit_3d() z_min must be less than z_max')
  }

  // Validate resolution (optional, default 20 for better performance)
  // Lower default than surfaces because 3D grids are O(n^3) - 20^3 = 8000 vs 30^3 = 27000
  let resolution = 20
  if (resolutionArg !== undefined) {
    if (typeof resolutionArg !== 'number' || !isFinite(resolutionArg) || resolutionArg < 2) {
      throw new Error('plot_implicit_3d() resolution must be a finite number >= 2')
    }
    resolution = Math.floor(resolutionArg)
  }

  // Validate color (optional, default '#3b82f6')
  const color = colorArg !== undefined ? validateColor(colorArg) : '#3b82f6'

  // Store implicit surface 3D
  storeImplicitSurface3D({
    formula: formulaString,
    xMin: xMinArg,
    xMax: xMaxArg,
    yMin: yMinArg,
    yMax: yMaxArg,
    zMin: zMinArg,
    zMax: zMaxArg,
    color,
    resolution,
  })
}
