/**
 * Generates Python code for simple wrapper functions.
 * These wrappers handle numpy array conversion and keyword arguments.
 * 
 * @param functionAccessPattern - Pattern for accessing JavaScript functions:
 *   - 'module': Use `_yudimath.functionName()` (primary path)
 *   - 'global': Use `__yudimath_functionName()` (fallback path)
 * @returns Python code string with all simple wrapper functions
 */
export function generateSimpleWrappersCode(functionAccessPattern: 'module' | 'global' = 'module'): string {
  const accessDraw = functionAccessPattern === 'module' ? '_yudimath.draw' : '__yudimath_draw'
  const accessFillDeterminant = functionAccessPattern === 'module' ? '_yudimath.fill_determinant' : '__yudimath_functions.fill_determinant'
  const accessShowFormula = functionAccessPattern === 'module' ? '_yudimath.show_formula' : '__yudimath_show_formula'
  const accessDrawMatrix = functionAccessPattern === 'module' ? '_yudimath.draw_matrix' : '__yudimath_draw_matrix'

  return `# Wrapper for draw() that handles keyword arguments and numpy arrays
def draw(vector, color=None):
    # Convert numpy array to list if needed
    import numpy as np
    if isinstance(vector, np.ndarray):
        vector = vector.tolist()
    elif hasattr(vector, 'tolist'):
        vector = vector.tolist()
    
    if color is not None:
        return ${accessDraw}(vector, color)
    else:
        return ${accessDraw}(vector)

# Wrapper for fill_determinant() that handles keyword arguments and numpy arrays
def fill_determinant(matrix, color=None):
    # Convert numpy array to list if needed
    import numpy as np
    if isinstance(matrix, np.ndarray):
        matrix = matrix.tolist()
    elif hasattr(matrix, 'tolist'):
        matrix = matrix.tolist()
    
    if color is not None:
        return ${accessFillDeterminant}(matrix, color)
    else:
        return ${accessFillDeterminant}(matrix)

# Wrapper for show_formula() that handles keyword arguments
# New signature: show_formula(formula, location, color=None, size=None)
# where location is [x, y] or [x, y, z]
def show_formula(formula, location, color=None, size=None):
    import numpy as np
    # Convert location to list if it's a numpy array
    if isinstance(location, np.ndarray):
        location = location.tolist()
    elif hasattr(location, 'tolist'):
        location = location.tolist()
    
    # Pass to JavaScript implementation
    if color is not None and size is not None:
        return ${accessShowFormula}(formula, location, color, size)
    elif color is not None:
        return ${accessShowFormula}(formula, location, color)
    elif size is not None:
        return ${accessShowFormula}(formula, location, None, size)
    else:
        return ${accessShowFormula}(formula, location)

# Wrapper for draw_matrix() that handles keyword arguments and numpy arrays
# New signature: draw_matrix(matrix, location, color=None, size=None)
# where location is [x, y] or [x, y, z]
def draw_matrix(matrix, location, color=None, size=None):
    # Convert numpy array to list if needed
    import numpy as np
    if isinstance(matrix, np.ndarray):
        matrix = matrix.tolist()
    elif hasattr(matrix, 'tolist'):
        matrix = matrix.tolist()
    
    # Convert location to list if it's a numpy array
    if isinstance(location, np.ndarray):
        location = location.tolist()
    elif hasattr(location, 'tolist'):
        location = location.tolist()
    
    # Pass to JavaScript implementation
    if color is not None and size is not None:
        return ${accessDrawMatrix}(matrix, location, color, size)
    elif color is not None:
        return ${accessDrawMatrix}(matrix, location, color)
    elif size is not None:
        return ${accessDrawMatrix}(matrix, location, None, size)
    else:
        return ${accessDrawMatrix}(matrix, location)
`
}

