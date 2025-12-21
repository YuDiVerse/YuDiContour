import { generateLambdaExtractionCode } from '../utils/lambdaExtraction'

/**
 * Generates Python code for the plot_implicit() wrapper function.
 * This wrapper handles keyword arguments, callable functions, and lambda expression extraction.
 * For callables that can't be extracted, it evaluates them on a grid and finds zero-crossings.
 * 
 * @param functionAccessPattern - Pattern for accessing JavaScript functions ('module' or 'global')
 * @returns Python code string with the complete plot_implicit() wrapper function
 */
export function generatePlotImplicitWrapperCode(functionAccessPattern: 'module' | 'global' = 'module'): string {
  const accessPlotImplicit = functionAccessPattern === 'module' 
    ? '_yudimath.plot_implicit' 
    : '__yudimath_plot_implicit'
  const accessPlotImplicitPoints = functionAccessPattern === 'module' 
    ? '_yudimath.plot_implicit_points' 
    : '__yudimath_plot_implicit_points'

  return `# Wrapper for plot_implicit() that handles keyword arguments and callables
def plot_implicit(equation, x_min=None, x_max=None, y_min=None, y_max=None, color=None):
    # Handle both positional and keyword arguments
    if x_min is None or x_max is None or y_min is None or y_max is None:
        raise ValueError("plot_implicit() requires x_min, x_max, y_min, and y_max arguments")
    
    # If equation is callable, try to extract expression or evaluate at grid points
    if callable(equation):
        import numpy as np
        # Try to extract expression from lambda (supports both lambda x: and lambda x, y:)
        original_callable = equation
        extracted_expression = None
        
        try:
${generateLambdaExtractionCode('equation', 'extracted_expression', {
  debugPrint: true,
  debugPrefix: '[plot_implicit wrapper] ',
  assignToOriginal: true,
  originalVarName: 'equation'
})}
        except Exception as e:
            print(f"[plot_implicit wrapper] Could not extract expression from callable: {e}")
            # For callables that can't be extracted, evaluate at grid points in Python
            # and find zero-crossings, then pass contour points to JavaScript
            try:
                # Create a grid and evaluate the function
                # Increased resolution to 300 for better quality while maintaining performance
                grid_resolution = 300
                dx = (x_max - x_min) / grid_resolution
                dy = (y_max - y_min) / grid_resolution
                
                # Evaluate at grid points and find zero-crossings
                contour_points = []
                
                # Helper function to interpolate zero-crossing on an edge
                # Uses improved interpolation for better accuracy near zero
                def interpolate_zero(p1, p2, v1, v2):
                    """Linear interpolation to find zero-crossing between two points"""
                    if abs(v1) < 1e-10:  # Very close to zero
                        return p1
                    if abs(v2) < 1e-10:  # Very close to zero
                        return p2
                    if np.sign(v1) == np.sign(v2):
                        return None  # No zero-crossing
                    # Linear interpolation: t = -v1 / (v2 - v1)
                    # Use more stable calculation for better accuracy
                    denominator = v2 - v1
                    if abs(denominator) < 1e-10:
                        # Values are very close, use midpoint
                        return (p1 + p2) / 2.0
                    t = -v1 / denominator
                    # Clamp t to [0, 1] to ensure we stay on the edge
                    t = max(0.0, min(1.0, t))
                    return p1 + t * (p2 - p1)
                
                # Evaluate function at all grid points
                grid_values = {}
                for i in range(grid_resolution + 1):
                    y = y_min + i * dy
                    for j in range(grid_resolution + 1):
                        x = x_min + j * dx
                        try:
                            val = float(original_callable(x, y))
                            if np.isfinite(val):
                                grid_values[(i, j)] = val
                        except:
                            pass
                
                # Process each cell to find zero-crossings
                for i in range(grid_resolution):
                    for j in range(grid_resolution):
                        # Get corner values
                        v00 = grid_values.get((i, j), None)
                        v10 = grid_values.get((i + 1, j), None)
                        v01 = grid_values.get((i, j + 1), None)
                        v11 = grid_values.get((i + 1, j + 1), None)
                        
                        # Skip if any corner is missing or invalid
                        if v00 is None or v10 is None or v01 is None or v11 is None:
                            continue
                        
                        # Get corner positions
                        x0 = x_min + j * dx
                        y0 = y_min + i * dy
                        x1 = x0 + dx
                        y1 = y0 + dy
                        
                        # Check each edge for zero-crossings
                        edges = [
                            # Left edge: (x0, y0) to (x0, y1)
                            ((x0, y0), (x0, y1), v00, v10),
                            # Bottom edge: (x0, y1) to (x1, y1)
                            ((x0, y1), (x1, y1), v10, v11),
                            # Right edge: (x1, y1) to (x1, y0)
                            ((x1, y1), (x1, y0), v11, v01),
                            # Top edge: (x1, y0) to (x0, y0)
                            ((x1, y0), (x0, y0), v01, v00),
                        ]
                        
                        for (px1, py1), (px2, py2), val1, val2 in edges:
                            if np.sign(val1) != np.sign(val2):
                                # Zero-crossing on this edge
                                if px1 == px2:
                                    # Vertical edge
                                    y_interp = interpolate_zero(py1, py2, val1, val2)
                                    if y_interp is not None:
                                        contour_points.append([float(px1), float(y_interp)])
                                else:
                                    # Horizontal edge
                                    x_interp = interpolate_zero(px1, px2, val1, val2)
                                    if x_interp is not None:
                                        contour_points.append([float(x_interp), float(py1)])
                
                if len(contour_points) > 0:
                    # For now, just pass all points in the order found
                    # The JavaScript side will handle smoothing and gap detection
                    # Convert to JavaScript-compatible format (list of lists)
                    points_list = [[float(p[0]), float(p[1])] for p in contour_points]
                    # Pass contour points to JavaScript
                    if color is not None:
                        return ${accessPlotImplicitPoints}(points_list, x_min, x_max, y_min, y_max, color)
                    else:
                        return ${accessPlotImplicitPoints}(points_list, x_min, x_max, y_min, y_max)
                else:
                    raise ValueError("plot_implicit() could not find any zero-crossings in the specified range")
            except Exception as e2:
                print(f"[plot_implicit wrapper] Grid evaluation failed: {e2}")
                raise ValueError(f"plot_implicit() could not evaluate callable function. Please use a string expression like 'x**2 + y**2 - 16' instead of lambda x, y: x**2 + y**2 - 16. Error: {str(e2)}")
    
    # Pass to JavaScript implementation
    if color is not None:
        return ${accessPlotImplicit}(equation, x_min, x_max, y_min, y_max, color)
    else:
        return ${accessPlotImplicit}(equation, x_min, x_max, y_min, y_max)`
}

