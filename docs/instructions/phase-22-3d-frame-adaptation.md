# Phase 22: Complete 3D Frame Adaptation

**See [00-introduction.md](00-introduction.md) for overview and development workflow.**

**Note**: This phase fixes incomplete 3D frame adaptation from 2D. The current 3D frame implementation is partially adapted and needs to be fully converted to support proper 3D coordinate systems.

---

### [x] Step 22.1: Fix 3D Frame Grids to Use Base Vectors

**Task**: Make frame grids properly align with base vectors, creating three plane grids (spanned by baseI-baseJ, baseI-baseK, baseJ-baseK).

**Current Issue**: 
- Grids are created but not properly aligned to base vectors
- Grids use standard GridHelper which doesn't align with arbitrary base vectors
- Only one grid is visible, not three separate plane grids

**Implementation**:
- Update `src/utils/grid3DFrame.ts`:
  - Create three separate grids aligned to base vector pairs:
    - Grid 1: Spanned by `baseI` and `baseJ` (XY plane in frame coordinates)
    - Grid 2: Spanned by `baseI` and `baseK` (XZ plane in frame coordinates)
    - Grid 3: Spanned by `baseJ` and `baseK` (YZ plane in frame coordinates)
  - Use custom geometry or properly transform GridHelper to align with base vectors
  - Position grids at frame origin
  - Scale grids based on base vector magnitudes
  - Apply proper rotations/transformations to align grids with base vector directions

**Tests**:
- Test grid alignment with different base vector orientations
- Test grid visibility for all three planes
- Test grid scaling with base vector magnitudes
- Test grid positioning at frame origin

**Commit**: `fix: align 3D frame grids with base vectors (three plane grids)`

---

### [x] Step 22.2: Add Z Component to Base Vector Sliders

**Task**: Add Z component sliders for baseI and baseJ vectors in Properties Panel.

**Current Issue**:
- Base I and Base J vectors only have X and Y sliders
- Base K vector has X, Y, Z sliders (correct)
- Base I and Base J should also have Z sliders for full 3D support

**Implementation**:
- Update `src/components/PropertiesPanel.tsx`:
  - Add `baseIZ`, `baseJZ` state variables
  - Add Z slider for Base I Vector (similar to Base K)
  - Add Z slider for Base J Vector (similar to Base K)
  - Update `handleBaseIXChange`, `handleBaseIYChange` to also handle Z component
  - Update `handleBaseJXChange`, `handleBaseJYChange` to also handle Z component
  - Ensure base vectors are stored as Point3D when in 3D mode
  - Update frame update logic to handle 3D base vectors

**Tests**:
- Test Base I Z slider updates frame baseI[2]
- Test Base J Z slider updates frame baseJ[2]
- Test all three components work together for baseI and baseJ
- Test 2D mode still works (Z should default to 0 or be ignored)

**Commit**: `feat: add Z component sliders for baseI and baseJ vectors`

---

### [x] Step 22.3: Update Code Generator for 3D Frame Properties

**Task**: Add z component to origin, base_i, base_j, and add base_k to generated code.

**Current Issue**:
- Code generator only includes 2D values: `origin = np.array([x, y])`
- Code generator only includes 2D base vectors: `base_i = np.array([x, y])`, `base_j = np.array([x, y])`
- Code generator doesn't include `base_k` at all
- For 3D frames, all three components should be included

**Implementation**:
- Update `src/utils/codeGenerator.ts`:
  - In `generateDefaultCode()`:
    - Check if frame is in 3D mode (`frame.mode === '3d'`)
    - If 3D mode:
      - Generate `origin = np.array([x, y, z])` using `origin3D` or `point2DTo3D(origin, 0)`
      - Generate `base_i = np.array([x, y, z])` using 3D baseI (convert from Point2D if needed)
      - Generate `base_j = np.array([x, y, z])` using 3D baseJ (convert from Point2D if needed)
      - Generate `base_k = np.array([x, y, z])` using `baseK` or default `[0, 0, 1]`
      - Update `basis_matrix` to be 3x3: `np.column_stack([base_i, base_j, base_k])`
    - If 2D mode:
      - Keep existing 2D code generation
  - In `generateCode()`:
    - Update code regeneration logic to handle 3D properties
    - Check for 3D mode and update accordingly
  - In `shouldRegenerateCode()`:
    - Check for `base_k` in code for 3D frames
    - Check for z components in origin, base_i, base_j for 3D frames

**Tests**:
- Test code generation for 3D frame includes all z components
- Test code generation for 3D frame includes base_k
- Test code generation for 2D frame still works (2D format)
- Test code regeneration detects 3D property changes
- Test basis_matrix is 3x3 for 3D frames, 2x2 for 2D frames

**Commit**: `feat: update code generator to include 3D frame properties (z components and base_k)`

---

### [x] Step 22.4: Remove Yellow Cube (Parallelepiped Edges)

**Task**: Remove the parallelepiped edge drawing from frame rendering. This should be drawn by a separate determinant function later.

**Current Issue**:
- `drawFrame3D()` draws yellow/gray parallelepiped edges (12 edges of a box)
- This should not be part of basic frame rendering
- A separate `fill_determinant_3d()` function will handle parallelepiped visualization later

**Implementation**:
- Update `src/utils/frameDrawing3D.ts`:
  - Remove parallelepiped edge drawing logic
  - Keep function signature but return empty group (or remove function if not needed)
  - Or: Make function optional/conditional based on a flag (for future determinant fill)
- Update `src/components/Canvas3D.tsx`:
  - Remove or comment out call to `drawFrame3D()` in `renderFrames()`
  - Remove `frameEdgesRef` if no longer needed
  - Remove cleanup logic for frame edges

**Tests**:
- Test frame rendering doesn't show parallelepiped edges
- Test frame selection still works (axes and grids should still be visible)
- Test frame rendering performance (should be slightly faster without edges)

**Commit**: `refactor: remove parallelepiped edges from frame rendering (will be handled by determinant function)`

---

### [x] Step 22.5: Ensure Base Vectors are Stored as Point3D in 3D Mode

**Task**: Ensure that when in 3D mode, baseI and baseJ are stored as Point3D, not Point2D.

**Current Issue**:
- Base vectors might be stored as Point2D even in 3D mode
- Type system allows `baseI: Point2D` and `baseJ: Point2D` in CoordinateFrame
- Need to ensure 3D frames use Point3D for all base vectors

**Implementation**:
- Review `src/types/index.ts`:
  - Check `CoordinateFrame` interface definition
  - Consider if baseI and baseJ should be `Point2D | Point3D` or always Point3D in 3D mode
  - Update type definitions if needed
- Update frame creation/update logic:
  - When creating/updating 3D frame, ensure baseI and baseJ are Point3D
  - Convert Point2D to Point3D when switching to 3D mode
  - Update `PropertiesPanel` to handle Point3D base vectors
- Update all code that accesses baseI/baseJ:
  - Ensure it handles Point3D correctly
  - Use `point2DTo3D()` helper when needed

**Tests**:
- Test frame creation in 3D mode stores baseI/baseJ as Point3D
- Test frame update in 3D mode preserves Point3D format
- Test mode switching from 2D to 3D converts base vectors to Point3D
- Test all base vector operations work with Point3D

**Commit**: `fix: ensure base vectors are stored as Point3D in 3D mode`

---

**Status**: ✅ **COMPLETED** - All steps completed:
- Step 22.1: Fixed 3D frame grids to use base vectors ✓
- Step 22.2: Added Z component to base vector sliders ✓
- Step 22.3: Updated code generator for 3D frame properties ✓
- Step 22.4: Removed yellow cube, implemented grid-based selection with hover effects ✓
- Step 22.5: Ensured base vectors are stored as Point3D in 3D mode ✓

