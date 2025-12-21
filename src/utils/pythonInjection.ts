import type { PythonFunctionCallback } from './pythonFunctions'
import { getRegisteredFunctionNames } from './pythonFunctionRegistry'
import { createPythonFunctionWrapper, updateCanvasInfoInPyodide } from './pythonContext'
import { generateAllWrappersCode } from './pythonInjection/templates/allWrappers'

/**
 * Injects JavaScript functions into Pyodide using the module-based approach.
 * This is the preferred method as it provides better namespace isolation.
 * 
 * @param pyodide - The Pyodide instance
 * @param jsFunctions - The JavaScript functions to inject
 * @param functionNames - Names of the functions being injected
 */
function injectViaModule(
  pyodide: any,
  jsFunctions: Record<string, PythonFunctionCallback>,
  functionNames: string[]
): void {
  pyodide.registerJsModule('__yudimath_functions', jsFunctions)
  
  // Initialize canvas info with defaults
  updateCanvasInfoInPyodide(pyodide)
  
  // Generate and execute Python wrapper code that handles keyword arguments
  // These wrappers convert keyword arguments to positional arguments for the JS functions
  // For plot(), we also handle callables by extracting their expression
  const pythonCode = generateAllWrappersCode('module')
  pyodide.runPython(pythonCode)
  
  console.log('[pythonFunctions] Functions injected via registerJsModule with keyword argument support:', functionNames)
}

/**
 * Injects JavaScript functions into Pyodide using the global scope approach.
 * This is a fallback method when registerJsModule is not available.
 * 
 * @param pyodide - The Pyodide instance
 * @param jsFunctions - The JavaScript functions to inject
 * @param functionNames - Names of the functions being injected
 */
function injectViaGlobals(
  pyodide: any,
  jsFunctions: Record<string, PythonFunctionCallback>,
  functionNames: string[]
): void {
  // Set JS functions with prefixed names in global scope
  for (const name of functionNames) {
    pyodide.globals.set(`__yudimath_${name}`, jsFunctions[name])
  }
  
  // Generate and execute Python wrapper code that handles keyword arguments
  const pythonCode = generateAllWrappersCode('global')
  pyodide.runPython(pythonCode)
  
  console.log('[pythonFunctions] Functions injected via globals.set with keyword argument support:', functionNames)
}

/**
 * Injects all registered Python functions into a Pyodide instance.
 * 
 * This function:
 * 1. Creates JavaScript wrappers for all registered functions
 * 2. Attempts to inject via registerJsModule (preferred method)
 * 3. Falls back to globals.set if registerJsModule is unavailable
 * 4. Has a final fallback that attempts global injection if the primary method fails
 * 
 * The Python wrappers handle:
 * - Keyword argument conversion to positional arguments
 * - NumPy array conversion to JavaScript arrays
 * - Lambda expression extraction for callable functions
 * - Adaptive sampling for plotting functions
 * 
 * @param pyodide - The Pyodide instance to inject functions into
 * @throws Error if all injection methods fail
 */
export function injectFunctionsIntoPyodide(pyodide: any): void {
  // Get all registered function names
  const functionNames = getRegisteredFunctionNames()
  
  // Create JavaScript wrappers for each registered function
  const jsFunctions: Record<string, PythonFunctionCallback> = {}
  for (const name of functionNames) {
    jsFunctions[name] = createPythonFunctionWrapper(name)
  }

  try {
    // Primary injection method: use registerJsModule if available
    if (typeof pyodide.registerJsModule === 'function') {
      injectViaModule(pyodide, jsFunctions, functionNames)
    } else {
      // Fallback: use globals.set if registerJsModule is not available
      injectViaGlobals(pyodide, jsFunctions, functionNames)
    }
  } catch (error: any) {
    // If primary injection fails, try fallback method
    console.error('[pythonFunctions] Error injecting functions into Python:', error)
    console.log('[pythonFunctions] Attempting fallback: direct global assignment')
    
    try {
      injectViaGlobals(pyodide, jsFunctions, functionNames)
    } catch (fallbackError: any) {
      console.error('[pythonFunctions] Fallback injection also failed:', fallbackError)
      throw fallbackError
    }
  }
}
