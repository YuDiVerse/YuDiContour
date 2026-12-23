import type { PythonFunctionCallback } from './pythonFunctions'
import { getFunctionImplementation, type Emit } from './pythonFunctionRegistry'
import { parsePythonArgs } from './pythonArgParsing'

// Re-export for convenience
export type { PythonFunctionCallback }

/** The size of the screen, which tells Python how many points a curve needs. */
export interface Resolution {
  width: number
  height: number
  pixelsPerUnit: number
}

/** Takes what the current run draws. Null while nothing runs. */
let currentEmit: Emit | null = null

export function startDrawing(emit: Emit): void {
  currentEmit = emit
}

export function stopDrawing(): void {
  currentEmit = null
}

/**
 * Create a Python function wrapper that can be injected into Pyodide
 * This creates a JavaScript function that Python can call
 * Handles both positional and keyword arguments
 */
export function createPythonFunctionWrapper(name: string): PythonFunctionCallback {
  return (...rawArgs: unknown[]) => {
    if (!currentEmit) {
      throw new Error(`Function '${name}' called outside of execution context`)
    }
    
    const implementation = getFunctionImplementation(name)
    if (!implementation) {
      throw new Error(`Function '${name}' is not registered`)
    }
    
    // Parse arguments (handle keyword arguments)
    const { positional, keywords } = parsePythonArgs(rawArgs)
    
    // Combine positional and keyword arguments into a single args array
    // Keyword arguments are added after positional arguments in the correct order
    const args: unknown[] = [...positional]
    
    // Add keyword arguments in a predictable order based on function name
    if (name === 'draw') {
      // draw(vector, color?)
      // If color is provided as keyword, add it
      if ('color' in keywords) {
        args.push(keywords.color)
      }
    } else if (name === 'plot') {
      // plot(formula, x_min, x_max, color?)
      // Handle keyword arguments for plot
      // If we have formula but missing x_min/x_max, get from keywords
      if (args.length === 1 && 'x_min' in keywords && 'x_max' in keywords) {
        args.push(keywords.x_min)
        args.push(keywords.x_max)
      } else if (args.length === 2) {
        // We have formula and one more arg - check if it's x_min or x_max
        if ('x_max' in keywords) {
          args.push(keywords.x_max)
        } else if ('x_min' in keywords) {
          // Insert x_min before the second arg
          const second = args.pop()
          args.push(keywords.x_min)
          if (second !== undefined) args.push(second)
        }
      }
      // Add color if provided as keyword
      if ('color' in keywords) {
        args.push(keywords.color)
      }
    } else if (name === 'show_formula' || name === 'draw_matrix') {
      // show_formula(formula, x, y, color?, size?) and draw_matrix(matrix, x, y, color?, size?)
      // Add color first if provided, then size
      if ('color' in keywords) {
        args.push(keywords.color)
      }
      if ('size' in keywords) {
        args.push(keywords.size)
      }
    } else {
      // For other functions, just append all keyword values
      Object.values(keywords).forEach(value => args.push(value))
    }
    
    // Execute the implementation
    try {
      implementation(args, currentEmit)
    } catch (error: any) {
      throw new Error(`Error in ${name}(): ${error.message}`, { cause: error })
    }
  }
}

/** Tells Python the resolution. The Python code reads these variables when it samples a curve. */
export function setResolution(pyodide: any, { width, height, pixelsPerUnit }: Resolution = { width: 1920, height: 1080, pixelsPerUnit: 100 }): void {
  pyodide.globals.set('__yudimath_canvas_width', width)
  pyodide.globals.set('__yudimath_canvas_height', height)
  pyodide.globals.set('__yudimath_pixels_per_unit', pixelsPerUnit)
  pyodide.globals.set('__yudimath_is_slider_change', false)
}
