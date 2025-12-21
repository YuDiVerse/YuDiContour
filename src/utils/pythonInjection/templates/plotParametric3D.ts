/**
 * Generates Python code for the 3D mode of plot_parametric() wrapper function.
 * This handles parametric curves in 3D: either expression strings (x(t), y(t), z(t)) 
 * or a single lambda function returning [x(t), y(t), z(t)].
 * 
 * @param functionAccessPattern - Pattern for accessing JavaScript functions ('module' or 'global')
 * @returns Python code string with the 3D mode logic for plot_parametric()
 */
export function generatePlotParametric3DCode(functionAccessPattern: 'module' | 'global' = 'module'): string {
  const accessPlotParametricPoints3D = functionAccessPattern === 'module' 
    ? '_yudimath.plot_parametric_points_3d' 
    : '__yudimath_plot_parametric_points_3d'

  return `        # Handle 3D mode with expression strings
        if is_3d_expressions:
            # 3D mode with expression strings: evaluate in Python
            try:
                import numpy as np
                t_range = t_max - t_min
            
                # Calculate optimal number of points
                pixels_covered = t_range * _pixels_per_unit
                if _is_slider_change:
                    points_per_pixel = 0.15
                    initial_n = max(50, int(pixels_covered * points_per_pixel))
                    initial_n = min(initial_n, 150)
                elif _pixels_per_unit > 200:
                    points_per_pixel = 8.0
                    initial_n = max(5000, int(pixels_covered * points_per_pixel))
                    initial_n = min(initial_n, 30000)
                elif _pixels_per_unit > 100:
                    points_per_pixel = 6.0
                    initial_n = max(3000, int(pixels_covered * points_per_pixel))
                    initial_n = min(initial_n, 25000)
                elif _pixels_per_unit > 50:
                    points_per_pixel = 5.0
                    initial_n = max(2000, int(pixels_covered * points_per_pixel))
                    initial_n = min(initial_n, 15000)
                else:
                    points_per_pixel = 4.0
                    initial_n = max(1000, int(pixels_covered * points_per_pixel))
                    initial_n = min(initial_n, 6000)
                
                # Evaluate expressions at t values
                points = []
                t_samples = np.linspace(t_min, t_max, initial_n)
                
                for t in t_samples:
                    try:
                        x_val = float(eval(x_func, {'t': t, 'np': np, 'math': __import__('math'), 'sin': np.sin, 'cos': np.cos, 'tan': np.tan, 'exp': np.exp, 'log': np.log, 'sqrt': np.sqrt, 'abs': abs}))
                        y_val = float(eval(y_func, {'t': t, 'np': np, 'math': __import__('math'), 'sin': np.sin, 'cos': np.cos, 'tan': np.tan, 'exp': np.exp, 'log': np.log, 'sqrt': np.sqrt, 'abs': abs}))
                        z_val = float(eval(z_func, {'t': t, 'np': np, 'math': __import__('math'), 'sin': np.sin, 'cos': np.cos, 'tan': np.tan, 'exp': np.exp, 'log': np.log, 'sqrt': np.sqrt, 'abs': abs}))
                        if np.isfinite(x_val) and np.isfinite(y_val) and np.isfinite(z_val):
                            points.append([float(x_val), float(y_val), float(z_val)])
                    except:
                        continue
                
                if len(points) == 0:
                    raise ValueError(f"plot_parametric() could not evaluate 3D expressions at any points in range [{t_min}, {t_max}]")
                
                # Convert to JavaScript-compatible format
                points_list = [[float(p[0]), float(p[1]), float(p[2])] for p in points]
                
                # Pass points to JavaScript using plot_parametric_points_3d
                if color is not None:
                    return ${accessPlotParametricPoints3D}(points_list, t_min, t_max, color)
                else:
                    return ${accessPlotParametricPoints3D}(points_list, t_min, t_max)
            except Exception as e:
                print(f"[plot_parametric wrapper] 3D expression evaluation failed: {e}")
                raise ValueError(f"plot_parametric() could not evaluate 3D expressions. Error: {str(e)}")
        
        if is_3d_lambda:
            # 3D mode: single function returning [x, y, z]
            original_func = x_func
            
            # Evaluate 3D function at points
            try:
                import numpy as np
                t_range = t_max - t_min
            
                # Calculate optimal number of points
                pixels_covered = t_range * _pixels_per_unit
                if _is_slider_change:
                    points_per_pixel = 0.15
                    initial_n = max(50, int(pixels_covered * points_per_pixel))
                    initial_n = min(initial_n, 150)
                elif _pixels_per_unit > 200:
                    points_per_pixel = 8.0
                    initial_n = max(5000, int(pixels_covered * points_per_pixel))
                    initial_n = min(initial_n, 30000)
                elif _pixels_per_unit > 100:
                    points_per_pixel = 6.0
                    initial_n = max(3000, int(pixels_covered * points_per_pixel))
                    initial_n = min(initial_n, 25000)
                elif _pixels_per_unit > 50:
                    points_per_pixel = 5.0
                    initial_n = max(2000, int(pixels_covered * points_per_pixel))
                    initial_n = min(initial_n, 15000)
                else:
                    points_per_pixel = 4.0
                    initial_n = max(1000, int(pixels_covered * points_per_pixel))
                    initial_n = min(initial_n, 6000)
                
                # Evaluate function at t values
                points = []
                t_samples = np.linspace(t_min, t_max, initial_n)
                
                eval_cache = {}
                for t in t_samples:
                    t_key = round(t, 12)
                    point = None
                    if t_key in eval_cache:
                        point = eval_cache[t_key]
                    else:
                        try:
                            result = original_func(t)
                            # Convert to list if needed
                            if hasattr(result, 'tolist'):
                                point_list = result.tolist()
                            elif isinstance(result, (list, tuple)):
                                point_list = list(result)
                            else:
                                point_list = [float(result[0]), float(result[1]), float(result[2])]
                            
                            if len(point_list) == 3:
                                x_val = float(point_list[0])
                                y_val = float(point_list[1])
                                z_val = float(point_list[2])
                                if np.isfinite(x_val) and np.isfinite(y_val) and np.isfinite(z_val):
                                    point = [x_val, y_val, z_val]
                                    eval_cache[t_key] = point
                                else:
                                    continue
                            else:
                                continue
                        except:
                            continue
                    
                    if point is not None:
                        points.append(point)
                
                if len(points) == 0:
                    raise ValueError(f"plot_parametric() could not evaluate 3D function at any points in range [{t_min}, {t_max}]")
                
                # Convert to JavaScript-compatible format
                points_list = [[float(p[0]), float(p[1]), float(p[2])] for p in points]
                
                # Pass points to JavaScript using plot_parametric_points_3d
                if color is not None:
                    return ${accessPlotParametricPoints3D}(points_list, t_min, t_max, color)
                else:
                    return ${accessPlotParametricPoints3D}(points_list, t_min, t_max)
            except Exception as e:
                print(f"[plot_parametric wrapper] 3D evaluation failed: {e}")
                raise ValueError(f"plot_parametric() could not evaluate 3D function. Error: {str(e)}")`
}

