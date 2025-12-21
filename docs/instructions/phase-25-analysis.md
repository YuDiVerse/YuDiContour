# Phase 25: Python Injection Refactoring - Analysis Document

## File Overview
- **File**: `src/utils/pythonInjection.ts`
- **Current Size**: 3091 lines
- **Target Size**: <300 lines (main file)
- **Main Function**: `injectFunctionsIntoPyodide(pyodide: any): void`

## Structure Analysis

### Main Function Structure
The file contains a single exported function `injectFunctionsIntoPyodide` that:
1. Gets registered function names
2. Creates JavaScript function wrappers
3. Attempts primary injection (using `registerJsModule`)
4. Falls back to direct global injection if primary fails

### Two Injection Paths

#### Primary Path (lines 17-1298)
- Uses `pyodide.registerJsModule('__yudimath_functions', jsFunctions)`
- Imports as `import __yudimath_functions as _yudimath`
- Functions accessed via `_yudimath.functionName()`

#### Fallback Path (lines 1300-3078)
- Uses `pyodide.globals.set('__yudimath_${name}', jsFunctions[name])`
- Functions accessed directly as `__yudimath_functionName()`
- **Note**: There's also a third variant (lines 1814-3078) that appears to be an older version

### Python Code Template Sections

#### 1. Canvas Setup (lines 31-42 in primary, similar in fallback)
```python
# Canvas information for screen-resolution-aware sampling
try:
    _canvas_width = __yudimath_canvas_width
    _canvas_height = __yudimath_canvas_height
    _pixels_per_unit = __yudimath_pixels_per_unit
    _is_slider_change = __yudimath_is_slider_change
except:
    # Fallback defaults
    _canvas_width = 1920
    _canvas_height = 1080
    _pixels_per_unit = 100
    _is_slider_change = False
```

#### 2. Simple Wrapper Functions
These handle numpy array conversion and keyword arguments:

- **draw()** (lines 45-56): Converts numpy arrays, handles optional color
- **fill_determinant()** (lines 544-555, 1089-1100): Converts numpy arrays, handles optional color
- **show_formula()** (lines 1105-1121): Converts location numpy arrays, handles optional color/size
- **draw_matrix()** (lines 1126-1148): Converts matrix and location numpy arrays, handles optional color/size

#### 3. Complex Wrapper Functions

##### plot() (lines 59-540)
- **Purpose**: Plot 2D functions
- **Key Features**:
  - Lambda expression extraction (lines 73-98)
  - Adaptive sampling algorithm (lines 103-528)
  - Memoization/caching (lines 170-194)
  - Recursive subdivision (`sample_adaptive` function, lines 196-370)
  - Error detection and threshold logic (lines 295-345)
  - Fallback sampling strategies (lines 458-521)
- **Size**: ~480 lines of Python code

##### plot_parametric() (lines 557-948)
- **Purpose**: Plot parametric curves (2D and 3D)
- **Modes**:
  1. **2D mode**: `plot_parametric(x_func, y_func, t_min, t_max, color?)`
  2. **3D expression mode**: `plot_parametric(x_func, y_func, z_func, t_min, t_max, color?)`
  3. **3D lambda mode**: `plot_parametric(lambda t: [x, y, z], t_min, t_max, color?)`
- **Key Features**:
  - Mode detection (lines 564-597)
  - 3D expression evaluation (lines 603-659)
  - 3D lambda evaluation (lines 661-744)
  - 2D lambda extraction (lines 767-799)
  - Coordinate scaling logic (lines 814-848)
  - Cached evaluation (lines 884-922)
- **Size**: ~390 lines of Python code

##### plot_surface() (lines 951-1026)
- **Purpose**: Plot 3D surfaces
- **Key Features**:
  - Lambda extraction for 2-parameter lambdas (lines 962-982)
  - Grid evaluation for non-extractable lambdas (lines 984-1017)
- **Size**: ~75 lines of Python code

##### plot_implicit_3d() (lines 1029-1086)
- **Purpose**: Plot 3D implicit surfaces
- **Key Features**:
  - Lambda extraction for 3-parameter lambdas (lines 1040-1060)
  - Error handling for non-extractable lambdas (lines 1071-1077)
- **Size**: ~57 lines of Python code

##### plot_implicit() (lines 1151-1295)
- **Purpose**: Plot 2D implicit curves
- **Key Features**:
  - Lambda extraction (lines 1163-1181)
  - Grid evaluation (lines 1186-1286)
  - Zero-crossing detection (lines 1230-1273)
  - Interpolation logic (`interpolate_zero` function, lines 1198-1215)
- **Size**: ~144 lines of Python code

### Common Patterns

#### Lambda Expression Extraction
Repeated pattern across multiple functions:
1. Use `inspect.getsource()` to get source code
2. Check for 'lambda' keyword
3. Extract expression after colon
4. Clean up: remove quotes, commas, parentheses, whitespace
5. Handle errors gracefully

**Locations**:
- `plot()`: lines 73-98
- `plot_parametric()`: lines 767-799 (2D), similar in 3D
- `plot_surface()`: lines 962-982
- `plot_implicit_3d()`: lines 1040-1060
- `plot_implicit()`: lines 1163-1181

#### Adaptive Sampling Logic
Complex algorithm used in `plot()`:
- Initial sampling based on zoom level and slider state
- Recursive subdivision based on error metrics
- Memoization for performance
- Multiple fallback strategies

**Key Components**:
- Initial sampling calculation (lines 111-144)
- Adaptive parameters (lines 151-164)
- Memoization cache (lines 170-194)
- Recursive subdivision function (lines 196-370)
- Error calculation (lines 276-345)
- Fallback strategies (lines 458-521)

#### Numpy Array Conversion
Repeated pattern:
```python
if isinstance(obj, np.ndarray):
    obj = obj.tolist()
elif hasattr(obj, 'tolist'):
    obj = obj.tolist()
```

**Locations**: draw(), fill_determinant(), show_formula(), draw_matrix()

### Code Duplication

#### Between Primary and Fallback Paths
- **Canvas setup**: Nearly identical (minor differences in variable names)
- **Wrapper functions**: Nearly identical (only difference is function access: `_yudimath.func()` vs `__yudimath_func()`)
- **Lambda extraction**: Identical across both paths
- **Adaptive sampling**: Identical in plot() wrapper

#### Within Same Path
- **Lambda extraction**: Repeated in plot(), plot_parametric(), plot_surface(), plot_implicit_3d(), plot_implicit()
- **Numpy conversion**: Repeated in multiple simple wrappers
- **Sampling calculation**: Similar logic in plot() and plot_parametric()

### Dependencies

#### External Dependencies
- `pythonFunctions.ts`: `PythonFunctionCallback` type
- `pythonFunctionRegistry.ts`: `getRegisteredFunctionNames()`
- `pythonContext.ts`: `createPythonFunctionWrapper()`, `updateCanvasInfoInPyodide()`

#### Internal Dependencies
- Canvas setup → Used by all wrappers
- Lambda extraction → Used by plot(), plot_parametric(), plot_surface(), plot_implicit_3d(), plot_implicit()
- Adaptive sampling → Used by plot() (could be reused by plot_parametric())

### Refactoring Plan

#### Step 1: Extract Canvas Setup
- Create `templates/canvasSetup.ts`
- Generate canvas initialization code
- Used by both primary and fallback paths

#### Step 2: Extract Simple Wrappers
- Create `templates/simpleWrappers.ts`
- Extract: draw(), fill_determinant(), show_formula(), draw_matrix()
- Generate template with function access pattern parameter

#### Step 3: Extract Lambda Extraction Utility
- Create `utils/lambdaExtraction.ts`
- Reusable function for extracting expressions from lambdas
- Support 1-parameter, 2-parameter, and 3-parameter lambdas

#### Step 4: Extract Adaptive Sampling
- Create `utils/adaptiveSampling.ts`
- Extract complete adaptive sampling algorithm
- Generate Python code template

#### Step 5-11: Extract Individual Wrapper Functions
- Extract each complex wrapper to its own template file
- Use extracted utilities (lambda extraction, adaptive sampling)
- Generate templates with function access pattern parameter

#### Step 12: Consolidate Paths
- Create unified template generator
- Eliminate duplication between primary and fallback
- Only difference: function access pattern

#### Step 13: Refactor Main Function
- Simplify to coordinator function
- Import and use all templates
- Keep only injection mechanism logic

### File Size Estimates (After Refactoring)

- **Main file** (`pythonInjection.ts`): ~200-250 lines
- **Canvas setup template**: ~50 lines
- **Simple wrappers template**: ~150 lines
- **Lambda extraction utility**: ~100 lines
- **Adaptive sampling utility**: ~400 lines
- **plot() wrapper template**: ~200 lines (using utilities)
- **plot_parametric() 2D template**: ~200 lines
- **plot_parametric() 3D template**: ~150 lines
- **plot_surface() template**: ~100 lines
- **plot_implicit() template**: ~150 lines
- **plot_implicit_3d() template**: ~80 lines
- **All wrappers consolidated**: ~800 lines (but will be split)

### Notes

1. **Third Python Code Block**: There appears to be a third variant starting at line 1814 that uses different function names (`__yudimath_plot_points` vs `_yudimath.plot_points`). This may be dead code or an alternative implementation.

2. **Function Access Patterns**:
   - Primary: `_yudimath.functionName()`
   - Fallback: `__yudimath_functionName()`
   - Third variant: `__yudimath_functionName()` (different naming)

3. **Error Handling**: Both paths have try-catch blocks, but fallback path has nested try-catch.

4. **Console Logging**: Different log messages for primary vs fallback paths.

