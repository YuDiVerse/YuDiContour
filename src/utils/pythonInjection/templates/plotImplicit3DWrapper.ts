import { generateLambdaExtractionCode } from '../utils/lambdaExtraction'

/**
 * Generates Python code for the plot_implicit_3d() wrapper function.
 * This wrapper handles keyword arguments, callable functions, and lambda expression extraction.
 * Note: Unlike plot_implicit(), this function does not support grid evaluation for non-extractable callables.
 * 
 * @param functionAccessPattern - Pattern for accessing JavaScript functions ('module' or 'global')
 * @returns Python code string with the complete plot_implicit_3d() wrapper function
 */
export function generatePlotImplicit3DWrapperCode(functionAccessPattern: 'module' | 'global' = 'module'): string {
  const accessPlotImplicit3D = functionAccessPattern === 'module' 
    ? '_yudimath.plot_implicit_3d' 
    : '__yudimath_plot_implicit_3d'

  return `# Wrapper for plot_implicit_3d() that handles keyword arguments and callables
def plot_implicit_3d(formula, x_min=None, x_max=None, y_min=None, y_max=None, z_min=None, z_max=None, color=None, resolution=None):
    # Handle both positional and keyword arguments
    if x_min is None or x_max is None or y_min is None or y_max is None or z_min is None or z_max is None:
        raise ValueError("plot_implicit_3d() requires x_min, x_max, y_min, y_max, z_min, and z_max arguments")
    
    # Check if formula is callable
    if callable(formula):
        # For callables, try to extract expression from source code first
        original_callable = formula
        extracted_expression = None
        
        try:
${generateLambdaExtractionCode('formula', 'extracted_expression', {
  debugPrint: false,
  debugPrefix: '',
  assignToOriginal: true,
  originalVarName: 'formula'
})}
        except Exception as e:
            # If extraction fails, try alternative methods
            # Method 2: Try to get source from __code__ if available (usually won't work for lambdas)
            try:
                if hasattr(formula, '__code__') and hasattr(formula.__code__, 'co_consts'):
                    pass  # Usually won't help for lambdas
            except:
                pass
        
        # If extraction still failed, provide helpful error message
        if extracted_expression is None:
            raise ValueError(
                "plot_implicit_3d() cannot extract expression from callable function. "
                "In Pyodide, inspect.getsource() may not work for all lambdas. "
                "Please use a string expression instead, e.g., "
                "'x**2 + y**2 + z**2 - 1' instead of lambda x, y, z: x**2 + y**2 + z**2 - 1"
            )
    
    # Build arguments list
    args = [formula, x_min, x_max, y_min, y_max, z_min, z_max]
    if color is not None:
        args.append(color)
    if resolution is not None:
        args.append(resolution)
    
    return ${accessPlotImplicit3D}(*args)`
}

