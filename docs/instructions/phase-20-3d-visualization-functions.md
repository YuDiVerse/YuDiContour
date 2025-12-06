# Phase 20: 3D Visualization Functions

**See [00-introduction.md](00-introduction.md) for overview and development workflow.**

**Note**: This phase extends the Python function API to support 3D visualizations: 3D vectors, 3D surfaces, 3D parametric curves, and 3D implicit surfaces. All existing 2D functions should continue to work in 2D mode.

**Testing Note**: Use the temporary 3D mode access method from Phase 17 (Step 17.3a) to test 3D visualization functions. This allows incremental testing before the full mode switching UI is implemented in Phase 21.

---

### [x] Step 20.1: Extend draw() Function for 3D Vectors
**Task**: Support drawing 3D vectors in 3D mode.

**Implementation**:
- Extend `draw()` function in Python context:
  - Accept 3D vectors: `draw(np.array([x, y, z]), color?)`
  - Detect vector dimension (2D vs 3D) based on array shape
  - Store 3D vectors in frame state
- Update `src/utils/pythonDraw.ts`:
  - Handle 3D vector creation
  - Validate 3D vector format
  - Store 3D vector data
- Extend `Vector` type to support 3D:
  - `start: Point2D | Point3D`
  - `end: Point2D | Point3D`
- Update vector rendering:
  - Render 3D vectors as 3D arrows in WebGL
  - Transform vectors to frame coordinate system
  - Support vector colors

**Tests**:
- Test 3D vector creation from Python
- Test 3D vector storage
- Test 3D vector rendering
- Test 2D vectors still work in 2D mode
- Test vector transformation

**Commit**: `feat: extend draw() function to support 3D vectors`

---

### [x] Step 20.2: Implement 3D Vector Rendering
**Task**: Render 3D vectors as arrows in WebGL.

**Implementation**:
- Create `src/utils/vectorDrawing3D.ts`:
  - `drawFrameVectors3D(scene, frame, camera, allFrames)` - Draw 3D vectors
  - Use Three.js ArrowHelper or custom geometry
  - Transform vectors to frame coordinate system
  - Apply vector colors
  - Scale arrow size appropriately
- Integrate into frame rendering
- Support multiple 3D vectors per frame
- Handle vectors that extend outside frame bounds

**Tests**:
- Test 3D vector rendering
- Test vector colors
- Test vector transformation
- Test multiple vectors
- Test vectors outside bounds

**Commit**: `feat: implement 3D vector rendering in WebGL`

---

### [x] Step 20.3: Implement plot_surface() Function
**Task**: Add function to plot 3D surfaces (z = f(x, y)).

**Implementation**:
- Add `plot_surface()` to Python function registry:
  - Signature: `plot_surface(formula, x_min, x_max, y_min, y_max, color?, resolution?)`
  - `formula`: Lambda function f(x, y) that returns z (e.g., `lambda x, y: x**2 + y**2`)
  - `x_min, x_max, y_min, y_max`: Domain bounds
  - `color`: Optional surface color
  - `resolution`: Optional grid resolution (default 50x50)
- Create `src/utils/pythonSurface.ts`:
  - `plotSurfaceImplementation()` - Handle surface plot creation
  - Extract lambda expression to string for evaluation
  - Evaluate formula over grid
  - Store surface data in frame state
- Add `SurfacePlot` type:
  ```typescript
  interface SurfacePlot {
    id: string
    formula: string  // Extracted from lambda expression
    xMin: number
    xMax: number
    yMin: number
    yMax: number
    color?: string
    resolution?: number
    vertices?: Point3D[][]  // Pre-computed vertices
  }
  ```

**Tests**:
- Test plot_surface function registration
- Test surface formula evaluation with lambda functions (e.g., `lambda x, y: x**2 + y**2`)
- Test lambda expression extraction to string
- Test surface data storage
- Test parameter validation
- Test surface with different resolutions

**Commit**: `feat: implement plot_surface() function for 3D surfaces`

---

### [x] Step 20.4: Implement 3D Surface Rendering
**Task**: Render 3D surfaces as meshes in WebGL.

**Implementation**:
- Create `src/utils/surfaceDrawing3D.ts`:
  - `drawFrameSurfaces3D(scene, frame, camera, allFrames)` - Draw 3D surfaces
  - Create mesh from surface vertices
  - Apply surface color/material
  - Support wireframe and solid rendering
  - Support transparency
  - Transform surface to frame coordinate system
- Optimize surface rendering:
  - Use indexed geometry for efficiency
  - Level of detail (LOD) based on camera distance
  - Frustum culling
- Support multiple surfaces per frame

**Tests**:
- Test surface mesh creation
- Test surface rendering
- Test surface colors
- Test wireframe mode
- Test transparency
- Test performance with large surfaces

**Commit**: `feat: implement 3D surface rendering as WebGL meshes`

---

### [x] Step 20.5: Extend plot_parametric() for 3D Curves
**Task**: Support 3D parametric curves (x(t), y(t), z(t)).

**Implementation**:
- Extend `plot_parametric()` function:
  - Support 3D curves: `plot_parametric(lambda t: [x(t), y(t), z(t)], t_min, t_max, color?)`
  - Detect curve dimension (2D vs 3D) based on return value
  - Store 3D parametric curves in frame state
- Update `ParametricPlot` type:
  - `points: Point2D[] | Point3D[]` - Support both 2D and 3D
  - `is3D?: boolean` - Mark 3D curves
  - `zFunc?: string` - Optional z function for 3D
- Update parametric plot evaluation:
  - Evaluate 3D parametric functions
  - Generate 3D curve points
  - Store 3D curve data
- Create `plot_parametric_points_3d()` function for pre-computed 3D points
- Update Python wrapper to detect 3D mode (when y_func is None and x_func returns [x, y, z])
- Evaluate 3D lambdas over grid when source extraction fails

**Tests**:
- Test 3D parametric curve creation
- Test 3D curve evaluation
- Test 3D curve storage
- Test 2D parametric curves still work
- Test curve parameter validation

**Commit**: `feat: extend plot_parametric() to support 3D curves`

---

### [x] Step 20.6: Implement 3D Parametric Curve Rendering
**Task**: Render 3D parametric curves as lines in WebGL.

**Implementation**:
- Create `src/utils/parametricDrawing3D.ts`:
  - `drawFrameParametricCurves3D(scene, frame, camera, allFrames)` - Draw 3D curves
  - Create line geometry from curve points
  - Apply curve colors
  - Support curve thickness
  - Transform curves to frame coordinate system (with nested frame support)
- Integrate into `Canvas3D` component
- Clean up parametric curves on frame updates
- Support multiple 3D curves per frame

**Tests**:
- Test 3D curve rendering
- Test curve colors
- Test curve transformation
- Test multiple curves
- Test nested frame transformations

**Commit**: `feat: implement 3D parametric curve rendering`

---

### [ ] Step 20.7: Implement plot_implicit_3d() Function
**Task**: Add function to plot 3D implicit surfaces (f(x, y, z) = 0).

**Implementation**:
- Add `plot_implicit_3d()` to Python function registry:
  - Signature: `plot_implicit_3d(formula, x_min, x_max, y_min, y_max, z_min, z_max, color?, resolution?)`
  - `formula`: Lambda function f(x, y, z) that returns value (e.g., `lambda x, y, z: x**2 + y**2 + z**2 - 1`)
  - `x_min, x_max, y_min, y_max, z_min, z_max`: Domain bounds
  - `color`: Optional surface color
  - `resolution`: Optional grid resolution
- Create `src/utils/pythonImplicit3D.ts`:
  - `plotImplicit3DImplementation()` - Handle implicit surface creation
  - Use marching cubes algorithm (or similar) to extract surface
  - Store implicit surface data in frame state
- Add `ImplicitSurface3D` type:
  ```typescript
  interface ImplicitSurface3D {
    id: string
    formula: string  // Extracted from lambda expression
    xMin: number
    xMax: number
    yMin: number
    yMax: number
    zMin: number
    zMax: number
    color?: string
    resolution?: number
    vertices?: Point3D[]
    faces?: number[][]
  }
  ```

**Tests**:
- Test plot_implicit_3d function registration
- Test implicit surface extraction (marching cubes)
- Test surface data storage
- Test parameter validation
- Test performance with different resolutions

**Commit**: `feat: implement plot_implicit_3d() function for 3D implicit surfaces`

---

### [ ] Step 20.8: Implement 3D Implicit Surface Rendering
**Task**: Render 3D implicit surfaces extracted from formulas.

**Implementation**:
- Create `src/utils/implicitDrawing3D.ts`:
  - `drawFrameImplicitSurfaces3D(scene, frame, camera, allFrames)` - Draw implicit surfaces
  - Render extracted mesh from marching cubes
  - Apply surface color/material
  - Support wireframe and solid rendering
  - Transform surface to frame coordinate system
- Optimize implicit surface rendering:
  - Cache extracted meshes
  - Level of detail based on camera distance
  - Frustum culling
- Support multiple implicit surfaces per frame

**Tests**:
- Test implicit surface rendering
- Test surface extraction accuracy
- Test surface colors
- Test wireframe mode
- Test performance with complex surfaces
- Test mesh caching

**Commit**: `feat: implement 3D implicit surface rendering`

---

### [x] Step 20.9: Extend fill_determinant() for 3x3 Matrices
**Task**: Extend `fill_determinant()` to accept 2x2 or 3x3 matrices and support 3D parallelepiped visualization.

**Implementation**:
- Refactor `fill_determinant()` function signature:
  - **New signature**: `fill_determinant(matrix, color?)` where `matrix` is a 2x2 or 3x3 numpy array
  - Detect matrix size (2x2 vs 3x3) from input
- Update `src/utils/pythonDeterminantFill.ts`:
  - Accept matrix input (2D array) only
  - Extract column vectors from matrix: `matrix[:, 0]`, `matrix[:, 1]`, `matrix[:, 2]` (for 3x3)
  - Calculate determinant:
    - 2x2: `det = matrix[0][0] * matrix[1][1] - matrix[0][1] * matrix[1][0]`
    - 3x3: Use Sarrus' rule or cofactor expansion
  - Store determinant fill data with dimension information
- Update `DeterminantFill` type in `src/types/index.ts`:
  ```typescript
  export interface DeterminantFill {
    id: string
    /** For 2x2: vector1 and vector2. For 3x3: vector1, vector2, vector3 */
    vector1: Point2D | Point3D
    vector2: Point2D | Point3D
    vector3?: Point3D  // Only for 3x3 matrices
    /** Matrix dimension: 2 for 2x2, 3 for 3x3 */
    dimension: 2 | 3
    color: string
    determinant?: number
  }
  ```
- Update validation in `src/utils/pythonValidation.ts`:
  - Add `toMatrix2D()` and `toMatrix3D()` helpers
  - Validate matrix dimensions and extract column vectors

**Tests**:
- Test 2x2 matrix input: `fill_determinant(np.array([[1, 2], [3, 4]]))`
- Test 3x3 matrix input: `fill_determinant(np.array([[1, 0, 0], [0, 1, 0], [0, 0, 1]]))`
- Test determinant calculation for both 2x2 and 3x3
- Test error handling for invalid matrix sizes (1x1, 4x4, non-square, etc.)
- Test color parameter

**Commit**: `feat: extend fill_determinant() to accept 2x2 or 3x3 matrices`

---

### [x] Step 20.10: Implement 3D Parallelepiped Rendering for 3x3 Determinants
**Task**: Render 3D parallelepipeds (volumes) for 3x3 matrix determinants in WebGL.

**Implementation**:
- Create `src/utils/determinantDrawing3D.ts`:
  - `drawFrameDeterminantFills3D(scene, frame, camera, allFrames)` - Draw 3D determinant fills
  - `calculateParallelepipedVertices(vector1: Point3D, vector2: Point3D, vector3: Point3D): Point3D[]`:
    - Calculate 8 vertices of parallelepiped:
      - `v0 = origin = [0, 0, 0]`
      - `v1 = vector1`
      - `v2 = vector2`
      - `v3 = vector3`
      - `v4 = vector1 + vector2`
      - `v5 = vector1 + vector3`
      - `v6 = vector2 + vector3`
      - `v7 = vector1 + vector2 + vector3`
  - Create Three.js mesh from parallelepiped vertices:
    - Use `THREE.BufferGeometry` with indexed faces
    - Create 6 faces (each face is a quadrilateral)
    - Apply semi-transparent material with color
    - Optionally draw wireframe edges for clarity
  - Transform parallelepiped to frame coordinate system
  - Support both 2D (parallelogram) and 3D (parallelepiped) rendering based on `dimension`
- Update `src/components/Canvas3D.tsx`:
  - Integrate `drawFrameDeterminantFills3D` into 3D rendering pipeline
  - Render 3D determinant fills for frames in 3D mode
- Handle 2D determinant fills in 3D mode:
  - Project 2D parallelograms onto the frame's baseI-baseJ plane
  - Set z-coordinate to 0 (or frame's baseK origin)
- Optimize rendering:
  - Use instanced geometry for multiple parallelepipeds
  - Frustum culling
  - Level of detail based on camera distance

**Tests**:
- Test 3D parallelepiped vertex calculation
- Test parallelepiped mesh creation
- Test 3D rendering with different camera angles
- Test color and transparency
- Test wireframe edges
- Test transformation to frame coordinate system
- Test 2D parallelogram rendering in 3D mode
- Test multiple determinant fills
- Test performance with multiple parallelepipeds

**Commit**: `feat: implement 3D parallelepiped rendering for 3x3 determinants`

---

### [x] Step 20.11: Extend show_formula() and draw_matrix() for 3D Coordinates
**Task**: Extend `show_formula()` and `draw_matrix()` to accept location as an array of 2 or 3 coordinates.

**Implementation**:
- Refactor `show_formula()` function signature:
  - **New signature**: `show_formula(formula, location, color?, size?)` where `location` is `[x, y]` or `[x, y, z]`
  - Detect coordinate dimension (2D vs 3D) from `location` array length
- Update `src/utils/pythonFormula.ts`:
  - Accept `location` as first coordinate argument (array)
  - Extract coordinates: `toPoint2D(location)` or `toPoint3D(location)`
  - Update `FormulaLabel` type to support 3D:
    ```typescript
    export interface FormulaLabel {
      id: string
      formula: string
      position: Point2D | Point3D  // Support both 2D and 3D
      color: string
      size?: number
    }
    ```
- Refactor `draw_matrix()` function signature:
  - **New signature**: `draw_matrix(matrix, location, color?, size?)` where `location` is `[x, y]` or `[x, y, z]`
  - Internally call `show_formula()` with location array
- Update `src/utils/pythonMatrix.ts`:
  - Accept `location` parameter (array)
  - Pass location array directly to `show_formula()`
- Update `src/utils/formulaDrawing.ts`:
  - Extend `drawFrameFormulas()` to handle 3D positions:
    - For 3D positions, project to screen using 3D-to-2D projection
    - Use camera and viewport state for 3D projection
    - Transform 3D position to frame coordinate system first
  - Create `drawFrameFormulas3D()` for 3D mode:
    - Use Three.js text rendering (e.g., `THREE.TextGeometry` or HTML overlay)
    - Position text at 3D coordinates in world space
    - Face camera (billboard) or maintain orientation
    - Scale text size based on camera distance
- Update `src/components/Canvas3D.tsx`:
  - Integrate 3D formula rendering
  - Use HTML overlay or Three.js sprites for text rendering
  - Handle 2D formulas in 3D mode (project to frame plane)

**Tests**:
- Test `show_formula()` with 2D location: `show_formula(r'x^2', [0, 0])`
- Test `show_formula()` with 3D location: `show_formula(r'x^2', [0, 0, 1])`
- Test `draw_matrix()` with 2D location: `draw_matrix(np.eye(2), [1, 1])`
- Test `draw_matrix()` with 3D location: `draw_matrix(np.eye(3), [1, 1, 1])`
- Test 3D formula rendering at different camera angles
- Test text scaling with camera distance
- Test text positioning in frame coordinate system
- Test error handling for invalid location formats (non-array, wrong length, etc.)

**Commit**: `feat: extend show_formula() and draw_matrix() to accept 2D or 3D location arrays`

---

**Status**: 🚧 **IN PROGRESS** - Steps 20.1-20.4 completed (3D vectors and surfaces), Steps 20.5-20.8 pending (parametric and implicit curves), Steps 20.9-20.11 completed (3x3 determinants and 3D coordinates for formulas)

