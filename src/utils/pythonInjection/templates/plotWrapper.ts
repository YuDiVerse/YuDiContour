import { generateLambdaExtractionCode } from '../utils/lambdaExtraction'
import { generateAdaptiveSamplingCode } from '../utils/adaptiveSampling'

/**
 * Generates Python code for the plot() wrapper function.
 * This wrapper handles keyword arguments, callable functions, and lambda expression extraction.
 * 
 * @param functionAccessPattern - Pattern for accessing JavaScript functions ('module' or 'global')
 * @returns Python code string with the complete plot() wrapper function
 */
export function generatePlotWrapperCode(functionAccessPattern: 'module' | 'global' = 'module'): string {
  const accessPlot = functionAccessPattern === 'module' 
    ? '_yudimath.plot' 
    : '__yudimath_plot'

  return `# Wrapper for plot() that handles keyword arguments and callables
def plot(formula, x_min=None, x_max=None, color=None):
    # Handle both positional and keyword arguments
    if x_min is None or x_max is None:
        raise ValueError("plot() requires x_min and x_max arguments")
    
    # If formula is callable, we need to evaluate it in Python and pass points
    # For now, try to extract expression, but if that fails, evaluate at points
    if callable(formula):
        import numpy as np
        # IMPORTANT: Save the original callable before any modifications
        original_callable = formula
        extracted_expression = None
        
        # Try to extract lambda expression
        try:
${generateLambdaExtractionCode('formula', 'extracted_expression', {
  debugPrint: true,
  debugPrefix: '[plot wrapper] ',
  assignToOriginal: true,
  originalVarName: 'formula'
})}
        except Exception as e:
            print(f"[plot wrapper] Will evaluate callable at points: {e}")
            # Extraction failed, will evaluate at points
        
        # Evaluate the function at many points and pass them directly
        # Use the original callable, not the potentially modified formula
        try:
${generateAdaptiveSamplingCode('original_callable', 'x_min', 'x_max', 'points', functionAccessPattern, '[plot wrapper] ')}
        except Exception as e2:
            print(f"[plot wrapper] Point evaluation failed: {e2}")
            raise ValueError(f"plot() could not evaluate callable function. Error: {str(e2)}")
    
    # Call the underlying JavaScript function with all arguments
    # Use extracted expression if available, otherwise use original formula
    formula_to_use = extracted_expression if 'extracted_expression' in locals() and extracted_expression is not None else formula
    if color is not None:
        return ${accessPlot}(formula_to_use, x_min, x_max, color)
    else:
        return ${accessPlot}(formula_to_use, x_min, x_max)`
}
