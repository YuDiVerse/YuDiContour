import { generateLambdaExtractionCode } from '../utils/lambdaExtraction'

/**
 * Generates Python code for the plot_surface() wrapper function.
 * This wrapper handles keyword arguments, callable functions, and lambda expression extraction.
 * 
 * @param functionAccessPattern - Pattern for accessing JavaScript functions ('module' or 'global')
 * @returns Python code string with the complete plot_surface() wrapper function
 */
export function generatePlotSurfaceWrapperCode(functionAccessPattern: 'module' | 'global' = 'module'): string {
  const accessPlotSurface = functionAccessPattern === 'module' 
    ? '_yudimath.plot_surface' 
    : '__yudimath_plot_surface'
  const accessPlotSurfacePoints = functionAccessPattern === 'module' 
    ? '_yudimath.plot_surface_points' 
    : '__yudimath_plot_surface_points'

  return `# Wrapper for plot_surface() that handles keyword arguments and callables
def plot_surface(formula, x_min=None, x_max=None, y_min=None, y_max=None, color=None, resolution=None):
    # Handle both positional and keyword arguments
    if x_min is None or x_max is None or y_min is None or y_max is None:
        raise ValueError("plot_surface() requires x_min, x_max, y_min, and y_max arguments")
    
    # Check if formula is callable
    if callable(formula):
        # For callables, try to extract expression from source code first
        original_callable = formula
        extracted_expression = None
        
        try:
${generateLambdaExtractionCode('formula', 'extracted_expression', {
  debugPrint: false,
  debugPrefix: '[plot_surface wrapper] ',
  assignToOriginal: true,
  originalVarName: 'formula'
})}
        except Exception as e:
            # If extraction fails, evaluate the lambda over a grid and pass vertices
            print(f"[plot_surface wrapper] Could not extract expression, will evaluate lambda over grid: {e}")
            import numpy as np
            
            # Use resolution if provided, otherwise default to 50
            grid_resolution = resolution if resolution is not None else 50
            
            # Create grid of (x, y) points
            x_values = np.linspace(x_min, x_max, grid_resolution)
            y_values = np.linspace(y_min, y_max, grid_resolution)
            
            # Evaluate lambda over grid
            vertices = []
            for y in y_values:
                row = []
                for x in x_values:
                    try:
                        z = float(original_callable(x, y))
                        if np.isfinite(z):
                            row.append([float(x), float(y), z])
                        else:
                            row.append([float(x), float(y), float('nan')])
                    except:
                        row.append([float(x), float(y), float('nan')])
                vertices.append(row)
            
            # Pass vertices to plot_surface_points
            args_list = [vertices, x_min, x_max, y_min, y_max]
            if color is not None:
                args_list.append(color)
            if resolution is not None:
                args_list.append(resolution)
            
            return ${accessPlotSurfacePoints}(*args_list)
    
    # Build arguments list
    args = [formula, x_min, x_max, y_min, y_max]
    if color is not None:
        args.append(color)
    if resolution is not None:
        args.append(resolution)
    
    return ${accessPlotSurface}(*args)`
}

