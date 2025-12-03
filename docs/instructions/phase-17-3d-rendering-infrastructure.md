# Phase 17: 3D Rendering Infrastructure

**See [00-introduction.md](00-introduction.md) for overview and development workflow.**

**Note**: This phase integrates WebGL/Three.js for 3D rendering while maintaining 2D canvas rendering for 2D mode. The system should support both rendering backends simultaneously.

---

### [x] Step 17.1: Research and Select 3D Rendering Library
**Task**: Evaluate and select a 3D rendering library (Three.js, Babylon.js, or raw WebGL).

**Implementation**:
- Research options:
  - **Three.js**: Mature, well-documented, large community
  - **Babylon.js**: Feature-rich, good performance
  - **Raw WebGL**: Maximum control, more complex
- **Decision**: Three.js selected for balance of features, performance, and ease of integration
- Documented decision and rationale in `docs/instructions/phase-17-library-research.md`
- Bundle size impact: ~150KB gzipped (acceptable, can be code-split)
- Compatible with React and TypeScript

**Research Results**:
- Three.js provides best balance of features, performance, and development speed
- Excellent TypeScript support with @types/three
- Good React compatibility
- Reasonable bundle size (~150KB gzipped for core)
- Active maintenance and large community
- See `docs/instructions/phase-17-library-research.md` for full research details

**Tests**:
- ✅ Library can be integrated with React
- ✅ TypeScript support available (@types/three)
- ✅ Browser compatibility verified (WebGL 1.0/2.0 support)
- ✅ Bundle size impact assessed (~150KB gzipped)

**Commit**: `feat: research and select 3D rendering library (Three.js)`

---

### [x] Step 17.2: Install and Configure 3D Rendering Library
**Task**: Install Three.js and set up basic configuration.

**Implementation**:
- Install Three.js: `npm install three @types/three`
- Install React Three Fiber (optional, for React integration): `npm install @react-three/fiber @react-three/drei`
- Create `src/utils/renderer3D.ts` with:
  - `createRenderer3D(canvas: HTMLCanvasElement): WebGLRenderer` - Create WebGL renderer
  - `createScene3D(): Scene` - Create 3D scene
  - `createCamera3D(fov, aspect, near, far): PerspectiveCamera` - Create perspective camera
  - `createOrthographicCamera3D(left, right, top, bottom, near, far): OrthographicCamera` - Create orthographic camera
- Configure renderer settings (antialiasing, pixel ratio, etc.)
- Set up basic lighting (ambient + directional)

**Tests**:
- Test renderer creation
- Test scene creation
- Test camera creation
- Test basic rendering (clear color)
- Verify WebGL context is created

**Commit**: `feat: install and configure Three.js for 3D rendering`

---

### [x] Step 17.3: Create 3D Canvas Component
**Task**: Create a React component that renders 3D content using WebGL.

**Implementation**:
- Create `src/components/Canvas3D.tsx`:
  - Similar structure to existing `Canvas.tsx` but uses WebGL
  - Manages Three.js scene, camera, renderer
  - Handles canvas resize
  - Provides render loop (requestAnimationFrame)
  - Accepts camera state as props
  - Renders 3D frames and objects
- Create `src/components/CanvasRenderer.tsx` (wrapper):
  - Conditionally renders `Canvas` (2D) or `Canvas3D` (3D) based on mode
  - Manages mode switching
  - Preserves state during mode switches
- Ensure canvas sizing matches container
- Handle high DPI displays

**Tests**:
- Test 3D canvas renders correctly
- Test canvas resize handling
- Test render loop performance
- Test WebGL context loss handling

**Commit**: `feat: create 3D canvas component with WebGL rendering`

---

### [x] Step 17.3a: Add Temporary 3D Mode Access for Testing
**Task**: Add a temporary way to enable 3D mode for testing before Phase 21 mode switching is complete.

**Implementation**:
- Add temporary 3D mode access (choose one approach):
  - **Option 1 (Recommended)**: URL parameter - `?mode=3d` enables 3D mode
    - Check `window.location.search` for `mode=3d` parameter
    - Set workspace mode to '3D' if parameter present
    - Add console log: "3D mode enabled via URL parameter"
  - **Option 2**: Environment variable - `REACT_APP_FORCE_3D_MODE=true`
    - Check environment variable in development
    - Enable 3D mode if set
  - **Option 3**: Hidden keyboard shortcut - Press `Ctrl+Shift+3` (or `Cmd+Shift+3` on Mac)
    - Add keyboard listener for development mode only
    - Toggle to 3D mode when pressed
    - Show console message
- Update `CanvasRenderer` to respect temporary mode setting
- **Important**: This is temporary for testing - will be replaced by proper UI in Phase 21
- Document the temporary access method in code comments

**Tests**:
- Test URL parameter enables 3D mode
- Test 3D canvas renders when mode is enabled
- Test that 2D mode still works when parameter not present
- Test temporary mode access doesn't break existing functionality

**Commit**: `feat: add temporary 3D mode access for testing (URL parameter)`

---

### [x] Step 17.4: Implement Basic 3D Grid and Axes Rendering
**Task**: Render 3D coordinate grid and axes in WebGL.

**Implementation**:
- Create `src/utils/grid3D.ts`:
  - `createGrid3D(size, divisions, color): GridHelper` - Create 3D grid
  - `createAxes3D(length, colors?): Group` - Create 3D axes (X=red, Y=green, Z=blue)
  - Support configurable grid step (similar to 2D)
  - Support infinite grid appearance (large but finite)
- Create `src/utils/axes3D.ts`:
  - `drawAxes3D(scene, camera, viewport)` - Draw 3D axes with labels
  - Position axes at origin
  - Add axis labels (X, Y, Z) using Three.js text or sprites
- Integrate grid and axes into `Canvas3D` component
- Ensure grid and axes are visible and properly scaled

**Tests**:
- Test grid rendering (enable 3D mode via temporary access method)
- Test axes rendering
- Test grid step configuration
- Test axes labels
- Test grid/axes visibility at different camera positions
- **Note**: Use temporary 3D mode access (from Step 17.3a) to test rendering

**Commit**: `feat: implement 3D grid and axes rendering`

---

### [x] Step 17.5: Create 3D Rendering Utilities
**Task**: Create utility functions for common 3D rendering operations.

**Implementation**:
- Create `src/utils/rendering3D.ts` with:
  - `createArrow3D(start: Point3D, end: Point3D, color, thickness): ArrowHelper` - Create 3D arrow
  - `createLine3D(points: Point3D[], color, width): Line` - Create 3D line/curve
  - `createSurface3D(vertices: Point3D[][], color, opacity): Mesh` - Create 3D surface mesh
  - `createPoint3D(position: Point3D, color, size): Points` - Create 3D point
  - `createText3D(text: string, position: Point3D, color, size): Sprite | Text` - Create 3D text label
  - `updateObject3DPosition(object, newPosition: Point3D)` - Update object position
  - `updateObject3DColor(object, color)` - Update object color
- Create material utilities:
  - `createMaterial3D(color, opacity, wireframe?)` - Create standard material
  - `createLineMaterial3D(color, width)` - Create line material
- Ensure all utilities work with Three.js objects

**Tests**:
- Test arrow creation
- Test line creation
- Test surface creation
- Test point creation
- Test text label creation
- Test material creation
- Test object updates

**Commit**: `feat: create 3D rendering utilities for common operations`

---

**Status**: ✅ **COMPLETE** - All steps completed (17.1 - 17.5)

