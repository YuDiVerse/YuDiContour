// SurfacePlot type is used in the function signature
import type { FunctionImplementation } from './pythonFunctionRegistry'
import { validateColor, isCallable } from './pythonValidation'

/**
 * Implementation of plot_surface(formula, x_min, x_max, y_min, y_max, color?, resolution?) function
 * Supports both string expressions and callable functions (lambdas) for formula
 * For callables, we store a special marker and the callable will be evaluated in Python
 */
export const plotSurfaceImplementation: FunctionImplementation = (
  args,
  _frameId,
  _storeVector,
  _storeFunction,
  _storeParametricPlot,
  _storeImplicitPlot,
  storeSurfacePlot,
  _storeDeterminantFill
) => {
  if (!storeSurfacePlot) {
    throw new Error('plot_surface() requires surface plot storage callback')
  }

  if (args.length < 5) {
    throw new Error('plot_surface() requires at least 5 arguments: formula, x_min, x_max, y_min, y_max')
  }

  const formulaArg = args[0]
  const xMinArg = args[1]
  const xMaxArg = args[2]
  const yMinArg = args[3]
  const yMaxArg = args[4]
  const colorArg = args.length > 5 ? args[5] : undefined
  const resolutionArg = args.length > 6 ? args[6] : undefined

  // Validate formula - should be a string (Python wrapper should have converted callables)
  let formulaString: string
  if (typeof formulaArg === 'string') {
    formulaString = formulaArg
  } else if (isCallable(formulaArg)) {
    // If we still receive a callable, the Python wrapper didn't convert it
    // This shouldn't happen, but handle it gracefully
    console.warn('[plotSurfaceImplementation] Received callable for formula, Python wrapper should have converted it')
    const obj = formulaArg as any
    if (obj.toString && typeof obj.toString === 'function') {
      try {
        formulaString = obj.toString()
        // If it's just a generic function representation, we can't use it
        if (formulaString.includes('<function') || formulaString.includes('<lambda')) {
          throw new Error(
            'plot_surface() callable functions must be converted to string expressions by the Python wrapper. Please use a string expression like "x**2 + y**2" instead of lambda x, y: x**2 + y**2'
          )
        }
      } catch (e) {
        throw new Error(
          'plot_surface() formula callable functions cannot be automatically converted. Please use a string expression like "x**2 + y**2" instead of lambda x, y: x**2 + y**2',
          { cause: e }
        )
      }
    } else {
      throw new Error('plot_surface() formula callable functions cannot be automatically converted. Please use a string expression instead.')
    }
  } else {
    throw new Error('plot_surface() formula must be a string expression or callable function')
  }

  // Validate bounds
  if (typeof xMinArg !== 'number' || !isFinite(xMinArg)) {
    throw new Error('plot_surface() x_min must be a finite number')
  }
  if (typeof xMaxArg !== 'number' || !isFinite(xMaxArg)) {
    throw new Error('plot_surface() x_max must be a finite number')
  }
  if (typeof yMinArg !== 'number' || !isFinite(yMinArg)) {
    throw new Error('plot_surface() y_min must be a finite number')
  }
  if (typeof yMaxArg !== 'number' || !isFinite(yMaxArg)) {
    throw new Error('plot_surface() y_max must be a finite number')
  }

  if (xMinArg >= xMaxArg) {
    throw new Error('plot_surface() x_min must be less than x_max')
  }
  if (yMinArg >= yMaxArg) {
    throw new Error('plot_surface() y_min must be less than y_max')
  }

  // Validate resolution (optional, default 50)
  let resolution = 50
  if (resolutionArg !== undefined) {
    if (typeof resolutionArg !== 'number' || !isFinite(resolutionArg) || resolutionArg < 2) {
      throw new Error('plot_surface() resolution must be a finite number >= 2')
    }
    resolution = Math.floor(resolutionArg)
  }

  // Validate color (optional, default '#3b82f6')
  const color = colorArg !== undefined ? validateColor(colorArg) : '#3b82f6'

  // Store surface plot
  storeSurfacePlot({
    formula: formulaString,
    xMin: xMinArg,
    xMax: xMaxArg,
    yMin: yMinArg,
    yMax: yMaxArg,
    color,
    resolution,
  })
}

