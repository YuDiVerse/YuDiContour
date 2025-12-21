/**
 * Generates Python code for adaptive sampling algorithm.
 * This algorithm intelligently samples functions by recursively subdividing intervals
 * where the function changes rapidly, ensuring high-quality rendering.
 * 
 * @param callableVarName - Name of the variable containing the callable function (e.g., 'original_callable')
 * @param xMinVar - Name of the variable for x_min (e.g., 'x_min')
 * @param xMaxVar - Name of the variable for x_max (e.g., 'x_max')
 * @param pointsVarName - Name of the list to collect points in (e.g., 'points')
 * @param functionAccessPattern - Pattern for accessing JavaScript functions ('module' or 'global')
 * @param debugPrefix - Prefix for debug print statements (e.g., '[plot wrapper] ')
 * @returns Python code string with the complete adaptive sampling algorithm
 */
export function generateAdaptiveSamplingCode(
  callableVarName: string,
  xMinVar: string,
  xMaxVar: string,
  pointsVarName: string,
  functionAccessPattern: 'module' | 'global' = 'module',
  debugPrefix: string = ''
): string {
  // Note: For 'global' access, we use __yudimath_plot_points (consistent with __yudimath_plot)
  // However, the existing fallback code uses _yudimath.plot_points, which may be a bug
  // We'll use the correct global pattern: __yudimath_plot_points
  const accessPlotPoints = functionAccessPattern === 'module' 
    ? '_yudimath.plot_points' 
    : '__yudimath_plot_points'

  return `            # For callable functions, we can't analyze the expression, so we must use dense sampling
            # to handle high-frequency functions. Use a conservative approach: always sample densely.
            x_range = ${xMaxVar} - ${xMinVar}
            
            # Intelligent adaptive sampling - automatically determines optimal density
            # Algorithm: Start with moderate sampling, then recursively subdivide based on error
            
            pixels_covered = x_range * _pixels_per_unit
            
            # Initial sampling: adapt to zoom level
            # When zoomed in (high pixels_per_unit), we need more points to capture detail
            # CRITICAL: Use even more points per pixel when very zoomed in to ensure smooth curves
            # This ensures we capture all oscillations visible on screen
            # BUT: Use lighter sampling for slider changes to keep sliders smooth and live
            if _is_slider_change:
                # Slider change - use MINIMAL sampling for maximum speed
                # This keeps sliders smooth and responsive
                # Use uniform sampling only - no adaptive refinement
                points_per_pixel = 0.15  # Ultra-minimal - 0.15 points per pixel for maximum speed
                initial_n = max(50, int(pixels_covered * points_per_pixel))
                initial_n = min(initial_n, 150)  # Very low cap for maximum speed
            elif _pixels_per_unit > 200:
                # Extremely zoomed in - use extremely dense sampling
                points_per_pixel = 8.0  # Increased from 5.0
                initial_n = max(5000, int(pixels_covered * points_per_pixel))
                initial_n = min(initial_n, 30000)  # Increased cap
            elif _pixels_per_unit > 100:
                # Very zoomed in - use very dense sampling
                points_per_pixel = 6.0  # Increased from 5.0
                initial_n = max(3000, int(pixels_covered * points_per_pixel))
                initial_n = min(initial_n, 25000)  # Increased cap
            elif _pixels_per_unit > 50:
                # Moderately zoomed in
                points_per_pixel = 5.0  # Increased from 4.5
                initial_n = max(2000, int(pixels_covered * points_per_pixel))
                initial_n = min(initial_n, 15000)  # Increased cap
            else:
                # Normal zoom
                points_per_pixel = 4.0
                initial_n = max(1000, int(pixels_covered * points_per_pixel))
                initial_n = min(initial_n, 6000)
            
            # Initialize
            ${pointsVarName} = []
            estimated_freq = 0.0
            max_slope = 0.0
            
            # Adaptive parameters - more aggressive when zoomed in
            # When zoomed in, we can see more detail, so use deeper recursion
            # But balance with performance - don't go too deep
            if _pixels_per_unit > 100:
                # Very zoomed in - use very aggressive sampling
                max_depth = 30  # Increased from 25
                min_step = (${xMaxVar} - ${xMinVar}) / 100000000  # Even finer (100M divisions)
            elif _pixels_per_unit > 50:
                # Moderately zoomed in
                max_depth = 25
                min_step = (${xMaxVar} - ${xMinVar}) / 50000000  # 50M divisions
            else:
                max_depth = 22
                min_step = (${xMaxVar} - ${xMinVar}) / 10000000  # Very fine
            
            # Pixel size in world coordinates - used to determine if we need more samples
            pixel_size_x = x_range / pixels_covered if pixels_covered > 0 else x_range / 1000
            
            # Memoization cache to avoid redundant function evaluations (major performance boost)
            eval_cache = {}
            cache_hits = 0
            cache_misses = 0
            
            def evaluate_with_cache(x):
                """Evaluate function with memoization for performance"""
                # Round to avoid floating point precision issues in cache
                x_key = round(x, 12)
                if x_key in eval_cache:
                    nonlocal cache_hits
                    cache_hits += 1
                    return eval_cache[x_key]
                nonlocal cache_misses
                cache_misses += 1
                try:
                    y = float(${callableVarName}(x))
                    if np.isfinite(y):
                        eval_cache[x_key] = y
                        return y
                    else:
                        eval_cache[x_key] = None
                        return None
                except:
                    eval_cache[x_key] = None
                    return None
            
            def sample_adaptive(x1, x2, y1_val, depth):
                """Recursively sample function, subdividing where it changes rapidly"""
                # Base case: interval too small or max depth reached
                if depth > max_depth or (x2 - x1) < min_step:
                    # Add midpoint if we don't have it yet
                    x = (x1 + x2) / 2
                    y = evaluate_with_cache(x)
                    if y is not None:
                        ${pointsVarName}.append([float(x), y])
                    return
                
                # If interval is smaller than a pixel, we're done (pixel-perfect)
                # This prevents infinite recursion
                if (x2 - x1) < pixel_size_x * 0.5:
                    return
                
                try:
                    # Evaluate at endpoints, midpoint, and quarter points for better derivative estimation
                    # Handle invalid points gracefully - don't skip entire intervals
                    # Use cached evaluation for performance
                    if y1_val is None:
                        y1_val = evaluate_with_cache(x1)
                    
                    y2 = evaluate_with_cache(x2)
                    
                    x_mid = (x1 + x2) / 2
                    y_mid = evaluate_with_cache(x_mid)
                    
                    # If all three points are invalid, try to subdivide anyway to find valid regions
                    if y1_val is None and y2 is None and y_mid is None:
                        # All invalid - subdivide to search for valid regions
                        sample_adaptive(x1, x_mid, None, depth + 1)
                        sample_adaptive(x_mid, x2, None, depth + 1)
                        return
                    
                    # If we have at least one valid point, continue with adaptive sampling
                    valid_points = [(x1, y1_val), (x_mid, y_mid), (x2, y2)]
                    valid_points = [(x, y) for x, y in valid_points if y is not None and np.isfinite(y)]
                    
                    if len(valid_points) < 2:
                        # Not enough valid points - subdivide to find more
                        sample_adaptive(x1, x_mid, y1_val, depth + 1)
                        sample_adaptive(x_mid, x2, y_mid, depth + 1)
                        return
                    
                    # Evaluate at quarter points for better curvature estimation
                    x_q1 = (x1 + x_mid) / 2
                    x_q3 = (x_mid + x2) / 2
                    y_q1 = evaluate_with_cache(x_q1)
                    y_q3 = evaluate_with_cache(x_q3)
                    
                    # Calculate linear interpolation at midpoint (use available valid points)
                    if y1_val is not None and y2 is not None:
                        y_linear = (y1_val + y2) / 2
                    elif y1_val is not None and y_mid is not None:
                        y_linear = y_mid  # Use midpoint as approximation
                    elif y2 is not None and y_mid is not None:
                        y_linear = y_mid
                    else:
                        y_linear = y_mid if y_mid is not None else (y1_val if y1_val is not None else y2)
                    
                    # Estimate first derivative (slope) at endpoints
                    dx = x2 - x1
                    slope1 = 0
                    slope2 = 0
                    if y1_val is not None and y_mid is not None and (x_mid - x1) > 0:
                        slope1 = (y_mid - y1_val) / (x_mid - x1)
                    if y_mid is not None and y2 is not None and (x2 - x_mid) > 0:
                        slope2 = (y2 - y_mid) / (x2 - x_mid)
                    
                    # Estimate second derivative (curvature) if quarter points are available
                    curvature = 0
                    if y_q1 is not None and y_q3 is not None and np.isfinite(y_q1) and np.isfinite(y_q3):
                        slope_q1 = (y_mid - y_q1) / (x_mid - x_q1) if (x_mid - x_q1) > 0 else 0
                        slope_q3 = (y_q3 - y_mid) / (x_q3 - x_mid) if (x_q3 - x_mid) > 0 else 0
                        curvature = abs(slope_q3 - slope_q1) / (x_q3 - x_q1) if (x_q3 - x_q1) > 0 else 0
                    else:
                        # Fallback: estimate curvature from slope change
                        curvature = abs(slope2 - slope1) / dx if dx > 0 else 0
                    
                    # Calculate error metric: combination of deviation from linear and curvature
                    # Use only valid y values for max_y calculation
                    valid_y_values = [abs(y) for y in [y1_val, y2, y_mid] if y is not None and np.isfinite(y)]
                    max_y = max(valid_y_values) if valid_y_values else 1
                    
                    # Calculate linear error only if we have valid midpoint
                    if y_mid is not None and np.isfinite(y_mid) and y_linear is not None:
                        linear_error = abs(y_mid - y_linear) / (max_y + 1)
                    else:
                        # If midpoint is invalid but endpoints are valid, assume high error (discontinuity)
                        linear_error = 1.0 if (y1_val is not None and y2 is not None) else 0.0
                    
                    # Normalize curvature by function scale and x-range
                    normalized_curvature = curvature * dx * dx / (max_y + 1) if max_y > 0 else 0
                    
                    # Combined error metric: linear error + curvature contribution
                    # Curvature is weighted less since it's a second-order effect
                    combined_error = linear_error + normalized_curvature * 0.3
                    
                    # Aggressive error detection for high-quality rendering
                    # Prioritize quality for high-frequency functions
                    # ADAPTIVE THRESHOLDS: More sensitive when zoomed in (higher pixels_per_unit)
                    # When zoomed in, smaller errors become visible, so use lower thresholds
                    should_subdivide = False
                    
                    # Adaptive thresholds based on zoom level
                    # Higher pixels_per_unit = more zoomed in = need more sensitive thresholds
                    # Use much less sensitive thresholds for slider changes to speed things up
                    if _is_slider_change:
                        # Slider change - use much less sensitive thresholds for speed
                        error_threshold = 0.005  # 0.5% error threshold (much less sensitive)
                        slope_threshold = 200  # Much higher slope change threshold
                    elif _pixels_per_unit > 100:
                        # Very zoomed in - extremely sensitive
                        error_threshold = 0.0001  # 0.01% error threshold
                        slope_threshold = 20  # Lower slope change threshold
                    elif _pixels_per_unit > 50:
                        # Moderately zoomed in - very sensitive
                        error_threshold = 0.0002  # 0.02% error threshold
                        slope_threshold = 30
                    else:
                        # Normal zoom - standard sensitivity
                        error_threshold = 0.0005  # 0.05% error threshold
                        slope_threshold = 50
                    
                    if y1_val is not None and y2 is not None and y_mid is not None:
                        # Linear interpolation error check
                        y_linear = (y1_val + y2) / 2
                        error = abs(y_mid - y_linear)
                        y_magnitude = max(abs(y1_val), abs(y2), abs(y_mid), 1)
                        
                        # Normalized error - use adaptive threshold based on zoom
                        normalized_error = error / y_magnitude if y_magnitude > 0 else 0
                        should_subdivide = normalized_error > error_threshold
                        
                        # Also check for rapid slope change (indicates high frequency)
                        if not should_subdivide:
                            slope1 = (y_mid - y1_val) / (x_mid - x1) if (x_mid - x1) > 0 else 0
                            slope2 = (y2 - y_mid) / (x2 - x_mid) if (x2 - x_mid) > 0 else 0
                            slope_change = abs(slope2 - slope1)
                            # If slope changes significantly, subdivide (adaptive threshold)
                            if slope_change > slope_threshold:
                                should_subdivide = True
                    else:
                        should_subdivide = True  # Always subdivide around discontinuities
                    
                    # Detect discontinuities - critical for functions like 1/tan(exp(x))
                    has_discontinuity = (y1_val is None) != (y2 is None) or (y_mid is None and (y1_val is not None or y2 is not None))
                    if has_discontinuity:
                        should_subdivide = True
                    
                    if should_subdivide:
                        # Function changes rapidly, has high curvature, or has discontinuities - subdivide
                        # Add valid points
                        if y_mid is not None and np.isfinite(y_mid):
                            ${pointsVarName}.append([float(x_mid), float(y_mid)])
                        
                        # Add quarter points if they're valid
                        if y_q1 is not None and np.isfinite(y_q1):
                            ${pointsVarName}.append([float(x_q1), float(y_q1)])
                        if y_q3 is not None and np.isfinite(y_q3):
                            ${pointsVarName}.append([float(x_q3), float(y_q3)])
                        
                        # Recursively subdivide both halves
                        sample_adaptive(x1, x_mid, y1_val, depth + 1)
                        sample_adaptive(x_mid, x2, y_mid, depth + 1)
                    else:
                        # Function is smooth - just add midpoint if valid
                        if y_mid is not None and np.isfinite(y_mid):
                            ${pointsVarName}.append([float(x_mid), float(y_mid)])
                except:
                    # If evaluation fails, try to subdivide anyway
                    x_mid = (x1 + x2) / 2
                    sample_adaptive(x1, x_mid, y1_val, depth + 1)
                    sample_adaptive(x_mid, x2, None, depth + 1)
            
            # Pixel-perfect initial sampling: one point per screen pixel column
            x_samples = np.linspace(${xMinVar}, ${xMaxVar}, initial_n)
            
            # For sliders, use ultra-fast path - minimal overhead
            if _is_slider_change:
                # Ultra-fast path for sliders - no tracking, no logging, direct evaluation
                # Skip caching overhead - direct evaluation is faster for small point counts
                for x in x_samples:
                    try:
                        y = float(${callableVarName}(x))
                        if np.isfinite(y):
                            ${pointsVarName}.append([float(x), y])
                    except:
                        pass  # Skip invalid points silently
                # Immediate return for sliders - no adaptive sampling, no logging
                # linspace is already sorted, so skip sort if possible
                if len(${pointsVarName}) > 0:
                    if len(${pointsVarName}) > 1 and ${pointsVarName}[0][0] > ${pointsVarName}[-1][0]:
                        ${pointsVarName}.sort(key=lambda p: p[0])
                    points_list = [[float(p[0]), float(p[1])] for p in ${pointsVarName}]
                    return ${accessPlotPoints}(points_list, ${xMinVar}, ${xMaxVar}, color if color is not None else None)
                else:
                    return ${accessPlotPoints}([], ${xMinVar}, ${xMaxVar}, color if color is not None else None)
            
            # Full path for non-slider executions
            initial_points = []
            valid_count = 0
            error_count = 0
            
            # First pass: batch evaluate all points using cached evaluation
            for x in x_samples:
                y = evaluate_with_cache(x)
                if y is not None:
                    ${pointsVarName}.append([float(x), y])
                    initial_points.append((x, y))
                    valid_count += 1
                else:
                    initial_points.append((x, None))
                    error_count += 1
            
            print(f"${debugPrefix}Initial pixel-perfect sampling: {valid_count} valid, {error_count} errors out of {initial_n} points")
            print(f"${debugPrefix}Cache stats: {cache_hits} hits, {cache_misses} misses (hit rate: {cache_hits/(cache_hits+cache_misses)*100:.1f}%)" if (cache_hits + cache_misses) > 0 else "${debugPrefix}Cache stats: no evaluations yet")
            
            # If we got very few valid points, try fallback
            if valid_count < 2:
                print(f"${debugPrefix}Only {valid_count} valid points found, trying fallback")
                if len(${pointsVarName}) > 0:
                    ${pointsVarName}.sort(key=lambda p: p[0])
                    points_list = [[float(p[0]), float(p[1])] for p in ${pointsVarName}]
                    return ${accessPlotPoints}(points_list, ${xMinVar}, ${xMaxVar}, color if color is not None else None)
            
            # Second pass: adaptive refinement between consecutive pixel samples
            # This ensures we capture all oscillations and discontinuities
            # Only for non-slider executions
            # CRITICAL: When zoomed in, we need to be more aggressive with refinement
            for i in range(len(initial_points) - 1):
                    x1, y1_val = initial_points[i]
                    x2, y2_val = initial_points[i + 1]
                    
                    # Calculate gap size in world coordinates
                    x_diff = x2 - x1
                    
                    # Always refine between pixel samples to catch rapid changes
                    # But be more aggressive when zoomed in (higher pixels_per_unit)
                    if _pixels_per_unit > 200:
                        # Extremely zoomed in - refine ALL gaps, no matter how small
                        sample_adaptive(x1, x2, y1_val, 0)
                    elif _pixels_per_unit > 100:
                        # Very zoomed in - refine even tiny gaps
                        if x_diff > pixel_size_x * 0.05:  # Refine if gap > 0.05 pixels (very small)
                            sample_adaptive(x1, x2, y1_val, 0)
                    elif _pixels_per_unit > 50:
                        # Moderately zoomed in
                        if x_diff > pixel_size_x * 0.2:  # Refine if gap > 0.2 pixels
                            sample_adaptive(x1, x2, y1_val, 0)
                    else:
                        # Normal zoom - refine if gap is significant
                        if x_diff > pixel_size_x * 1.0:  # Refine if gap > 1.0 pixels
                            sample_adaptive(x1, x2, y1_val, 0)
            
            # Sort points by x coordinate (adaptive sampling may add points out of order)
            ${pointsVarName}.sort(key=lambda p: p[0])
            
            print(f"${debugPrefix}Evaluated {len(${pointsVarName})} points from callable function")
            
            # Fallback: if no points were collected, try simple uniform sampling
            if len(${pointsVarName}) == 0:
                print(f"${debugPrefix}No points collected, trying fallback uniform sampling")
                # Try a simpler approach: just evaluate at evenly spaced points
                # Use a denser grid for fallback to increase chances of finding valid points
                fallback_points = []
                fallback_n = max(200, min(500, initial_n * 2))  # Use more points for fallback
                error_count = 0
                success_count = 0
                last_error = None
                last_success_x = None
                
                # Try with a denser grid
                for x in np.linspace(${xMinVar}, ${xMaxVar}, fallback_n):
                    try:
                        y = float(${callableVarName}(x))
                        if np.isfinite(y):
                            fallback_points.append([float(x), y])
                            success_count += 1
                            last_success_x = x
                        else:
                            error_count += 1
                    except ZeroDivisionError as e:
                        error_count += 1
                        last_error = f"ZeroDivisionError: {str(e)}"
                        continue
                    except (ValueError, OverflowError, TypeError) as e:
                        error_count += 1
                        last_error = f"{type(e).__name__}: {str(e)}"
                        continue
                    except Exception as e:
                        error_count += 1
                        last_error = f"{type(e).__name__}: {str(e)}"
                        # Only print first few errors to avoid spam
                        if error_count <= 3:
                            print(f"${debugPrefix}Fallback: Error at x={x}: {e}")
                        continue
                
                if len(fallback_points) > 0:
                    ${pointsVarName} = fallback_points
                    print(f"${debugPrefix}Fallback collected {len(${pointsVarName})} points (had {error_count} errors, last success at x={last_success_x})")
                else:
                    # Try one more time with even denser sampling
                    print(f"${debugPrefix}Fallback failed, trying ultra-dense sampling")
                    ultra_dense_points = []
                    # Use very dense sampling for difficult functions
                    ultra_n = 5000  # Very dense
                    for x in np.linspace(${xMinVar}, ${xMaxVar}, ultra_n):
                        try:
                            y = float(${callableVarName}(x))
                            if np.isfinite(y):
                                ultra_dense_points.append([float(x), y])
                        except:
                            continue
                    
                    if len(ultra_dense_points) > 0:
                        ${pointsVarName} = ultra_dense_points
                        print(f"${debugPrefix}Ultra-dense sampling collected {len(${pointsVarName})} points")
                    else:
                        error_msg = f"plot() could not evaluate callable function at any points in range [${xMinVar}, ${xMaxVar}]"
                        if last_error:
                            error_msg += f". Last error: {last_error}"
                        error_msg += f". Tried {fallback_n} and {ultra_n} points."
                        raise ValueError(error_msg)
            
            # Convert points to a JavaScript-compatible format (list of lists)
            # Pyodide will handle the conversion, but we ensure it's a plain Python list
            points_list = [[float(p[0]), float(p[1])] for p in ${pointsVarName}]
            
            # Pass points directly to JavaScript - use plot_points function
            return ${accessPlotPoints}(points_list, ${xMinVar}, ${xMaxVar}, color if color is not None else None)`
}


