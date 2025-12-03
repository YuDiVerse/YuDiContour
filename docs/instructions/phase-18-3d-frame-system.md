# Phase 18: 3D Frame System and Coordinate Transformations

**See [00-introduction.md](00-introduction.md) for overview and development workflow.**

**Note**: This phase extends the frame system to support 3D coordinate systems with three base vectors (i, j, k). 2D frames remain supported as a special case where k = [0,0,1] and z = 0.

**Testing Note**: Use the temporary 3D mode access method from Phase 17 (Step 17.3a) to test 3D functionality. This allows incremental testing before the full mode switching UI is implemented in Phase 21.

---

### [x] Step 18.1: Extend Frame Data Structure for 3D Base Vectors
**Task**: Update frame creation and editing to support 3D base vectors.

**Implementation**:
- Update `CoordinateFrame` interface (already extended in Phase 16):
  - Ensure `baseK` is properly handled
  - Ensure `origin3D` is properly handled
  - Add validation: base vectors must not be coplanar (determinant != 0)
- Update frame creation logic:
  - When creating frame in 3D mode, allow setting baseK vector
  - Default baseK to [0, 0, 1] for new frames
  - Validate base vectors form valid basis (non-coplanar)
- Update frame properties editor:
  - Add input fields for baseK vector (x, y, z)
  - Add input field for origin3D (x, y, z) in 3D mode
  - Show/hide 3D fields based on frame mode
  - Validate 3D base vectors

**Tests**:
- Test frame creation with 3D base vectors
- Test base vector validation
- Test frame properties editor with 3D fields
- Test that 2D frames still work (baseK = [0,0,1])
- Test nested 3D frames

**Commit**: `feat: extend frame data structure to support 3D base vectors`

---

### [x] Step 18.2: Implement 3D Frame Coordinate Grid
**Task**: Render 3D coordinate grid based on frame's base vectors.

**Implementation**:
- Create `src/utils/grid3DFrame.ts`:
  - `createFrameGrid3D(frame: CoordinateFrame): GridHelper[]` - Create grid based on base vectors
  - Grid lines should follow directions of baseI, baseJ, baseK
  - Grid spacing based on base vector magnitudes
  - Grid should fill frame bounds (3D box/parallelepiped)
  - Transform grid to parent coordinate system
- Render grid within frame bounds only
- Support nested 3D frames (grid relative to parent)
- Grid should be visually distinct from background grid
- Handle non-orthogonal base vectors (skewed grid)

**Tests**:
- Test 3D grid calculation based on base vectors
- Test grid transformation to parent coordinates
- Test grid rendering within bounds
- Test grid with non-orthogonal base vectors
- Test nested 3D frame grids

**Commit**: `feat: implement 3D frame coordinate grid based on base vectors`

---

### [x] Step 18.3: Implement 3D Frame Axes
**Task**: Render 3D axes for each frame based on its coordinate system.

**Implementation**:
- Create `src/utils/axes3DFrame.ts`:
  - `drawFrameAxes3D(scene, frame, camera)` - Draw frame axes in 3D
  - Axes should follow baseI (X-axis), baseJ (Y-axis), baseK (Z-axis) directions
  - Color code: X=red, Y=green, Z=blue (or match frame's base vector colors)
  - Add axis labels showing frame coordinate values
  - Position axes at frame origin
  - Transform axes to parent coordinate system
- Support nested frames (axes relative to parent)
- Ensure axes are visible and properly scaled
- Handle axes that extend outside frame bounds

**Tests**:
- Test 3D axes rendering
- Test axes follow base vector directions
- Test axis labels
- Test axes transformation
- Test nested frame axes

**Commit**: `feat: implement 3D frame axes rendering`

---

### [x] Step 18.4: Extend Frame Drawing for 3D Mode
**Task**: Render 3D frame boundaries and visual representation.

**Implementation**:
- Create `src/utils/frameDrawing3D.ts`:
  - `drawFrame3D(scene, frame, camera, allFrames)` - Draw 3D frame
  - Frame bounds in 3D: parallelepiped defined by base vectors
  - Draw frame edges (12 edges of parallelepiped)
  - Draw frame faces (optional, with transparency)
  - Highlight selected frame
  - Support nested frames (child frames within parent)
- Frame visualization:
  - Wireframe edges for frame bounds
  - Optional face rendering with transparency
  - Selection highlight (brighter edges or different color)
- Transform frame bounds to parent coordinate system
- Clip content to frame bounds (3D clipping)

**Tests**:
- Test 3D frame rendering
- Test frame bounds calculation
- Test frame selection highlighting
- Test nested 3D frames
- Test frame clipping

**Commit**: `feat: extend frame drawing for 3D mode`

---

### [x] Step 18.5: Implement 3D Frame Viewport (Pan/Zoom/Rotate)
**Task**: Extend frame viewport to support 3D navigation within frames.

**Implementation**:
- Extend `ViewportState` for 3D frames:
  - Add `camera3D?: CameraState` to frame viewport
  - Frame maintains its own 3D camera (position, target, rotation)
  - Frame camera is independent of background camera
- Implement frame-level 3D navigation:
  - Click and drag within frame: rotate frame view
  - Mouse wheel within frame: zoom frame view
  - Right-click drag: pan frame view
  - Frame pan/zoom/rotate only affects frame's internal viewport
- Frame coordinate system is infinite in 3D - can navigate within frame independently
- Support nested frames with independent 3D navigation

**Tests**:
- Test frame 3D camera state management
- Test frame rotation within frame bounds
- Test frame zooming within frame bounds
- Test frame panning within frame bounds
- Test nested frame 3D navigation independence
- Test that frame navigation doesn't affect background

**Commit**: `feat: implement 3D frame viewport with pan/zoom/rotate`

---

### [x] Step 18.6: Extend Frame Selection for 3D
**Task**: Update frame selection to work in 3D space.

**Implementation**:
- Update frame selection logic:
  - Ray casting from camera through mouse position
  - Intersect ray with frame bounds (parallelepiped)
  - Select frame if intersection found
  - Handle overlapping frames (select closest to camera)
- Visual feedback for selected frame:
  - Highlight frame edges
  - Show frame properties panel
  - Display frame coordinate system info
- Support selecting nested frames
- Deselect on background click (or empty space click)

**Tests**:
- Test frame selection via ray casting
- Test selection of overlapping frames
- Test nested frame selection
- Test frame deselection
- Test selection visual feedback

**Commit**: `feat: extend frame selection for 3D space using ray casting`

---

### [x] Step 18.7: Implement 3D Frame Drawing Mode
**Task**: Allow users to draw 3D frames by defining parallelepipeds.

**Implementation**:
- Extend frame drawing mode for 3D:
  - User draws base rectangle (defines baseI and baseJ directions)
  - User drags to set height/depth (defines baseK direction and magnitude)
  - Or: user draws three edges to define parallelepiped
- Alternative: Interactive frame creation:
  - Click to set origin
  - Drag to set baseI direction and magnitude
  - Drag to set baseJ direction and magnitude
  - Drag to set baseK direction and magnitude
- Snap frame corners to 3D grid (if enabled)
- Create frame with calculated base vectors
- Support drawing frames inside existing 3D frames (nested)

**Tests**:
- Test 3D frame drawing
- Test frame creation with three base vectors
- Test grid snapping in 3D
- Test nested 3D frame creation
- Test frame bounds calculation

**Commit**: `feat: implement 3D frame drawing mode with parallelepiped creation`

---

**Status**: ✅ **COMPLETE** - All steps completed (18.1 - 18.7)

