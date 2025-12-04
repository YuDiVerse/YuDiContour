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

### [ ] Step 20.3: Implement plot_surface() Function
**Task**: Add function to plot 3D surfaces (z = f(x, y)).

**Implementation**:
- Add `plot_surface()` to Python function registry:
  - Signature: `plot_surface(formula, x_min, x_max, y_min, y_max, color?, resolution?)`
  - `formula`: Function f(x, y) that returns z
  - `x_min, x_max, y_min, y_max`: Domain bounds
  - `color`: Optional surface color
  - `resolution`: Optional grid resolution (default 50x50)
- Create `src/utils/pythonSurface.ts`:
  - `plotSurfaceImplementation()` - Handle surface plot creation
  - Evaluate formula over grid
  - Store surface data in frame state
- Add `SurfacePlot` type:
  ```typescript
  interface SurfacePlot {
    id: string
    formula: string | ((x: number, y: number) => number)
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
- Test surface formula evaluation
- Test surface data storage
- Test parameter validation
- Test surface with different resolutions

**Commit**: `feat: implement plot_surface() function for 3D surfaces`

---

### [ ] Step 20.4: Implement 3D Surface Rendering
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

### [ ] Step 20.5: Extend plot_parametric() for 3D Curves
**Task**: Support 3D parametric curves (x(t), y(t), z(t)).

**Implementation**:
- Extend `plot_parametric()` function:
  - Support 3D curves: `plot_parametric(lambda t: [x(t), y(t), z(t)], t_min, t_max, color?)`
  - Detect curve dimension (2D vs 3D) based on return value
  - Store 3D parametric curves in frame state
- Update `ParametricPlot` type:
  - `points: Point2D[] | Point3D[]` - Support both 2D and 3D
- Update parametric plot evaluation:
  - Evaluate 3D parametric functions
  - Generate 3D curve points
  - Store 3D curve data

**Tests**:
- Test 3D parametric curve creation
- Test 3D curve evaluation
- Test 3D curve storage
- Test 2D parametric curves still work
- Test curve parameter validation

**Commit**: `feat: extend plot_parametric() to support 3D curves`

---

### [ ] Step 20.6: Implement 3D Parametric Curve Rendering
**Task**: Render 3D parametric curves as lines in WebGL.

**Implementation**:
- Create `src/utils/parametricDrawing3D.ts`:
  - `drawFrameParametricCurves3D(scene, frame, camera, allFrames)` - Draw 3D curves
  - Create line geometry from curve points
  - Apply curve colors
  - Support curve thickness
  - Transform curves to frame coordinate system
- Optimize curve rendering:
  - Adaptive sampling based on curvature
  - Line smoothing
- Support multiple 3D curves per frame

**Tests**:
- Test 3D curve rendering
- Test curve colors
- Test curve transformation
- Test multiple curves
- Test curve smoothing

**Commit**: `feat: implement 3D parametric curve rendering`

---

### [ ] Step 20.7: Implement plot_implicit_3d() Function
**Task**: Add function to plot 3D implicit surfaces (f(x, y, z) = 0).

**Implementation**:
- Add `plot_implicit_3d()` to Python function registry:
  - Signature: `plot_implicit_3d(formula, x_min, x_max, y_min, y_max, z_min, z_max, color?, resolution?)`
  - `formula`: Function f(x, y, z) that returns value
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
    formula: string | ((x: number, y: number, z: number) => number)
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

**Status**: 🚧 **IN PROGRESS** - Steps 20.1-20.2 completed (3D vectors), Steps 20.3-20.8 pending (surfaces and curves)

