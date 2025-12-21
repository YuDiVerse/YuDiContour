import { generatePlotParametric2DCode } from './plotParametric2D'
import { generatePlotParametric3DCode } from './plotParametric3D'

/**
 * Generates Python code for the complete plot_parametric() wrapper function.
 * This includes mode detection (2D vs 3D) and argument shifting logic.
 * 
 * @param functionAccessPattern - Pattern for accessing JavaScript functions ('module' or 'global')
 * @returns Python code string with the complete plot_parametric() wrapper function
 */
export function generatePlotParametricWrapperCode(functionAccessPattern: 'module' | 'global' = 'module'): string {
  return `# Wrapper for plot_parametric() that handles keyword arguments and callables
def plot_parametric(x_func, y_func=None, z_func=None, t_min=None, t_max=None, color=None):
    # Handle both positional and keyword arguments
    # Support three modes:
    # 1. 2D: plot_parametric(x_func, y_func, t_min, t_max, color?)
    # 2. 3D lambda: plot_parametric(lambda t: [x(t), y(t), z(t)], t_min, t_max, color?)
    # 3. 3D expressions: plot_parametric(x_func, y_func, z_func, t_min, t_max, color?)
    
    # Detect 3D mode with expression strings (z_func provided and is string)
    is_3d_expressions = z_func is not None and isinstance(z_func, str) and not callable(x_func) and not callable(y_func)
    
    # Detect 3D mode with lambda (y_func is None and x_func returns [x, y, z])
    is_3d_lambda = False
    if y_func is None and z_func is None and callable(x_func):
        # Test if it returns a 3D point
        try:
            test_result = x_func(0.0)
            if isinstance(test_result, (list, tuple)) and len(test_result) == 3:
                is_3d_lambda = True
            elif hasattr(test_result, '__len__') and len(test_result) == 3:
                is_3d_lambda = True
        except:
            pass  # Not 3D mode, treat as 2D
    
    is_3d_mode = is_3d_expressions or is_3d_lambda
    
    # Handle argument shifting: if z_func is actually a number (t_min was passed as 3rd arg)
    if z_func is not None and not isinstance(z_func, str) and not callable(z_func):
        try:
            float(z_func)
            # z_func is actually a number, so it's probably t_min from 2D mode
            # Shift arguments: z_func -> t_min, t_min -> t_max, t_max -> color
            if t_min is None:
                t_min = z_func
                z_func = None
                is_3d_mode = False
            elif t_max is None:
                t_max = z_func
                z_func = None
                is_3d_mode = False
        except:
            pass
    
    if t_min is None or t_max is None:
        raise ValueError("plot_parametric() requires t_min and t_max arguments")
    
    if is_3d_mode:
${generatePlotParametric3DCode(functionAccessPattern)}
    else:
${generatePlotParametric2DCode(functionAccessPattern)}`
}

