import { generateLambdaExtractionCode } from '../utils/lambdaExtraction'

/**
 * Generates Python code for the 2D mode of plot_parametric() wrapper function.
 * This handles parametric curves in 2D: x(t) and y(t).
 * 
 * @param functionAccessPattern - Pattern for accessing JavaScript functions ('module' or 'global')
 * @returns Python code string with the 2D mode logic for plot_parametric()
 */
export function generatePlotParametric2DCode(functionAccessPattern: 'module' | 'global' = 'module'): string {
  const accessPlotParametric = functionAccessPattern === 'module' 
        ? '_yudimath.plot_parametric' 
        : '__yudimath_plot_parametric'
  const accessPlotParametricPoints = functionAccessPattern === 'module' 
        ? '_yudimath.plot_parametric_points' 
        : '__yudimath_plot_parametric_points'

  return `        # 2D mode: x_func and y_func (original behavior)
        # Check if x_func or y_func are callables
        x_is_callable = callable(x_func)
        y_is_callable = callable(y_func) if y_func is not None else False
        
        # If both are strings, pass through to JavaScript
        if not x_is_callable and not y_is_callable:
            if color is not None:
                return ${accessPlotParametric}(x_func, y_func, t_min, t_max, color)
            else:
                return ${accessPlotParametric}(x_func, y_func, t_min, t_max)
        
        # If either is callable, we need to evaluate in Python
        # Save original callables
        original_x_func = x_func if x_is_callable else None
        original_y_func = y_func if y_is_callable else None
        
        # Try to extract expressions from callables (similar to plot())
        x_func_string = None
        y_func_string = None
        
        if x_is_callable:
            try:
${generateLambdaExtractionCode('x_func', 'x_func_string', {
  debugPrint: false,
  debugPrefix: '',
  assignToOriginal: true,
  originalVarName: 'x_func'
})}
            except Exception:
                pass  # Will evaluate at points
        
        if y_is_callable:
            try:
${generateLambdaExtractionCode('y_func', 'y_func_string', {
  debugPrint: false,
  debugPrefix: '',
  assignToOriginal: true,
  originalVarName: 'y_func'
})}
            except Exception:
                pass  # Will evaluate at points
        
        # If we successfully extracted both expressions, use them
        if x_func_string is not None and y_func_string is not None:
            if color is not None:
                return ${accessPlotParametric}(x_func_string, y_func_string, t_min, t_max, color)
            else:
                return ${accessPlotParametric}(x_func_string, y_func_string, t_min, t_max)
        
        # Otherwise, evaluate callables at points
        # Use adaptive sampling similar to plot()
        try:
            import numpy as np
            t_range = t_max - t_min
            
            # First, estimate coordinate range by sampling multiple points across the range
            # This helps determine if we need more points for large coordinate values
            # Sample more points to better catch the maximum coordinate value
            estimated_max_coord = 1.0
            try:
                # Sample 20 points across the range for better estimation
                num_samples = 20
                sample_t = np.linspace(t_min, t_max, num_samples)
                for t_val in sample_t:
                    try:
                        if x_is_callable and original_x_func is not None:
                            x_val = float(original_x_func(t_val))
                        else:
                            x_val = float(eval(x_func, {'t': t_val, 'np': np, 'math': __import__('math'), 'sin': np.sin, 'cos': np.cos, 'tan': np.tan, 'exp': np.exp, 'log': np.log, 'sqrt': np.sqrt, 'abs': abs}))
                        if y_is_callable and original_y_func is not None:
                            y_val = float(original_y_func(t_val))
                        else:
                            y_val = float(eval(y_func, {'t': t_val, 'np': np, 'math': __import__('math'), 'sin': np.sin, 'cos': np.cos, 'tan': np.tan, 'exp': np.exp, 'log': np.log, 'sqrt': np.sqrt, 'abs': abs}))
                        if np.isfinite(x_val) and np.isfinite(y_val):
                            estimated_max_coord = max(estimated_max_coord, abs(x_val), abs(y_val))
                    except:
                        pass
            except:
                pass  # If sampling fails, use default
            
            # Conservative scaling: only apply for coordinates > 10
            # Use more aggressive scaling for large values to ensure quality
            # For coordinates ≤ 10: no scaling (coordinate_scale = 1.0)
            # For coordinates > 10: more aggressive linear scaling
            if estimated_max_coord > 10:
                # More aggressive: divide by 20 instead of 30 for better quality
                coordinate_scale = 1.0 + (estimated_max_coord - 10.0) / 20.0  # More aggressive linear scaling
                coordinate_scale = min(coordinate_scale, 15.0)  # Cap at 15x (increased from 10x)
            else:
                coordinate_scale = 1.0  # No scaling for small values - preserve existing behavior
            
            # Calculate optimal number of points based on range, zoom, AND coordinate scale
            pixels_covered = t_range * _pixels_per_unit
            
            # Initial sampling: adapt to zoom level and coordinate scale
            if _is_slider_change:
                # Slider change - use minimal sampling
                points_per_pixel = 0.15
                initial_n = max(50, int(pixels_covered * points_per_pixel * coordinate_scale))
                initial_n = min(initial_n, 150)
            elif _pixels_per_unit > 200:
                points_per_pixel = 8.0
                initial_n = max(5000, int(pixels_covered * points_per_pixel * coordinate_scale))
                initial_n = min(initial_n, 30000)
            elif _pixels_per_unit > 100:
                points_per_pixel = 6.0
                initial_n = max(3000, int(pixels_covered * points_per_pixel * coordinate_scale))
                initial_n = min(initial_n, 25000)
            elif _pixels_per_unit > 50:
                points_per_pixel = 5.0
                initial_n = max(2000, int(pixels_covered * points_per_pixel * coordinate_scale))
                initial_n = min(initial_n, 15000)
            else:
                points_per_pixel = 4.0
                initial_n = max(1000, int(pixels_covered * points_per_pixel * coordinate_scale))
                initial_n = min(initial_n, 6000)
            
            # Evaluate functions at t values
            points = []
            t_samples = np.linspace(t_min, t_max, initial_n)
            
            # Memoization cache for function evaluations
            eval_cache_x = {}
            eval_cache_y = {}
            
            def evaluate_x_with_cache(t):
                t_key = round(t, 12)
                if t_key in eval_cache_x:
                    return eval_cache_x[t_key]
                try:
                    if x_is_callable and original_x_func is not None:
                        val = float(original_x_func(t))
                    else:
                        # String expression - evaluate using eval (with t in namespace)
                        val = float(eval(x_func, {'t': t, 'np': np, 'math': __import__('math'), 'sin': np.sin, 'cos': np.cos, 'tan': np.tan, 'exp': np.exp, 'log': np.log, 'sqrt': np.sqrt, 'abs': abs}))
                    if np.isfinite(val):
                        eval_cache_x[t_key] = val
                        return val
                    else:
                        eval_cache_x[t_key] = None
                        return None
                except:
                    eval_cache_x[t_key] = None
                    return None
            
            def evaluate_y_with_cache(t):
                t_key = round(t, 12)
                if t_key in eval_cache_y:
                    return eval_cache_y[t_key]
                try:
                    if y_is_callable and original_y_func is not None:
                        val = float(original_y_func(t))
                    else:
                        # String expression - evaluate using eval (with t in namespace)
                        val = float(eval(y_func, {'t': t, 'np': np, 'math': __import__('math'), 'sin': np.sin, 'cos': np.cos, 'tan': np.tan, 'exp': np.exp, 'log': np.log, 'sqrt': np.sqrt, 'abs': abs}))
                    if np.isfinite(val):
                        eval_cache_y[t_key] = val
                        return val
                    else:
                        eval_cache_y[t_key] = None
                        return None
                except:
                    eval_cache_y[t_key] = None
                    return None
            
            # Evaluate at all t samples
            for t in t_samples:
                x_val = evaluate_x_with_cache(t)
                y_val = evaluate_y_with_cache(t)
                if x_val is not None and y_val is not None:
                    points.append([float(x_val), float(y_val)])
            
            if len(points) == 0:
                raise ValueError(f"plot_parametric() could not evaluate functions at any points in range [{t_min}, {t_max}]")
            
            # Sort points by t (they should already be sorted, but ensure it)
            # Note: For parametric plots, we don't sort by x or y - we keep t order
            
            # Convert to JavaScript-compatible format
            points_list = [[float(p[0]), float(p[1])] for p in points]
            
            # Pass points to JavaScript
            if color is not None:
                return ${accessPlotParametricPoints}(points_list, t_min, t_max, color)
            else:
                return ${accessPlotParametricPoints}(points_list, t_min, t_max)
        except Exception as e:
            print(f"[plot_parametric wrapper] Evaluation failed: {e}")
            raise ValueError(f"plot_parametric() could not evaluate functions. Error: {str(e)}")`
}


