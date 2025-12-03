# Phase 16: 3D Type System and Core Infrastructure

**See [00-introduction.md](00-introduction.md) for overview and development workflow.**

**Architectural Principle**: 2D mode is a special case of 3D space where z=0 (or fixed z plane). All coordinate systems, transformations, and data structures should be designed to support 3D natively, with 2D being a constrained view.

---

### [ ] Step 16.1: Extend Type Definitions for 3D Support
**Task**: Add 3D types and extend existing types to support both 2D and 3D modes.

**Implementation**:
- Extend `src/types/index.ts` with:
  - `Point3D = [number, number, number]` - 3D point type
  - `Vector3D = [number, number, number]` - 3D vector type
  - `CoordinateMode = '2D' | '3D'` - Mode discriminator
  - Extend `ViewportState` to include:
    - `mode: CoordinateMode` - Current coordinate mode
    - For 3D mode: camera position, rotation, field of view (add in later phase)
  - Extend `CoordinateFrame` to include:
    - `mode: CoordinateMode` - Frame coordinate mode (inherits from workspace or can be overridden)
    - `baseK?: [number, number, number]` - Third base vector for 3D (optional, defaults to [0,0,1] in 2D mode)
    - `origin3D?: [number, number, number]` - 3D origin (optional, defaults to [x, y, 0] in 2D mode)
  - Create utility type `Point = Point2D | Point3D` for mode-agnostic points
  - Create utility type `Vector = Vector2D | Vector3D` for mode-agnostic vectors
- Add type guards:
  - `isPoint3D(point: Point): point is Point3D`
  - `isVector3D(vector: Vector): vector is Vector3D`
  - `is3DMode(mode: CoordinateMode): mode is '3D'`

**Tests**:
- Test type definitions compile correctly
- Test type guards work correctly
- Test that 2D types remain compatible
- Test that existing code still works with extended types

**Commit**: `feat: extend type system to support 3D coordinates`

---

### [ ] Step 16.2: Create 3D Coordinate Transformation Utilities
**Task**: Implement 3D coordinate transformation functions that work alongside existing 2D functions.

**Implementation**:
- Create `src/utils/coordinates3D.ts` with:
  - `worldToScreen3D(point: Point3D, viewport, camera)`: Convert 3D world coordinates to screen (2D projection)
  - `screenToWorld3D(screenPoint: Point2D, viewport, camera, depth?)`: Convert screen coordinates to 3D world (ray casting)
  - `transform3D(point: Point3D, matrix: Matrix4x4)`: Apply 4x4 transformation matrix
  - `rotate3D(point: Point3D, axis: Vector3D, angle: number)`: Rotate point around axis
  - `scale3D(point: Point3D, scale: number | Vector3D)`: Scale point
  - `translate3D(point: Point3D, translation: Vector3D)`: Translate point
- Create `src/utils/matrix3D.ts` with:
  - `createIdentityMatrix4x4()`: Create 4x4 identity matrix
  - `createTranslationMatrix4x4(tx, ty, tz)`: Create translation matrix
  - `createRotationMatrix4x4(axis, angle)`: Create rotation matrix
  - `createScaleMatrix4x4(sx, sy, sz)`: Create scale matrix
  - `multiplyMatrix4x4(a, b)`: Multiply two 4x4 matrices
  - `invertMatrix4x4(matrix)`: Invert 4x4 matrix
- Ensure functions handle 2D as special case (z=0)

**Tests**:
- Test 3D coordinate transformations
- Test matrix operations
- Test that 2D points (z=0) transform correctly
- Test edge cases (zero vectors, singular matrices)
- Test transformation composition

**Commit**: `feat: implement 3D coordinate transformation utilities`

---

### [ ] Step 16.3: Extend Frame Transformations for 3D
**Task**: Extend frame transformation functions to support 3D base vectors and coordinate systems.

**Implementation**:
- Extend `src/utils/frameTransforms.ts` with 3D variants:
  - `frameToScreen3D(point: Point3D, frame, parentViewport, camera)`: Transform 3D frame coordinates to screen
  - `screenToFrame3D(screenPoint: Point2D, frame, parentViewport, camera)`: Transform screen to 3D frame coordinates
  - `frameToParent3D(point: Point3D, frame)`: Transform 3D frame coordinates to parent world coordinates
  - `parentToFrame3D(point: Point3D, frame)`: Transform parent world to 3D frame coordinates
- Support 3D base vectors (i, j, k):
  - Calculate transformation matrix from 3D base vectors
  - Handle non-orthogonal base vectors
  - Support nested 3D frames
- Ensure backward compatibility: 2D frames work as before (baseK = [0,0,1], z=0)

**Tests**:
- Test 3D frame transformations
- Test nested 3D frames
- Test that 2D frames still work correctly
- Test non-orthogonal base vectors
- Test transformation accuracy

**Commit**: `feat: extend frame transformations to support 3D coordinate systems`

---

### [ ] Step 16.4: Add 3D Vector Math Utilities
**Task**: Implement 3D vector operations needed for transformations and visualizations.

**Implementation**:
- Create `src/utils/vector3D.ts` with:
  - `add3D(a: Vector3D, b: Vector3D): Vector3D` - Vector addition
  - `subtract3D(a: Vector3D, b: Vector3D): Vector3D` - Vector subtraction
  - `scale3D(v: Vector3D, s: number): Vector3D` - Scalar multiplication
  - `dot3D(a: Vector3D, b: Vector3D): number` - Dot product
  - `cross3D(a: Vector3D, b: Vector3D): Vector3D` - Cross product
  - `magnitude3D(v: Vector3D): number` - Vector magnitude
  - `normalize3D(v: Vector3D): Vector3D` - Normalize vector
  - `angle3D(a: Vector3D, b: Vector3D): number` - Angle between vectors
  - `project3D(v: Vector3D, onto: Vector3D): Vector3D` - Projection
  - `distance3D(a: Point3D, b: Point3D): number` - Distance between points
- Add functions for base vector operations:
  - `orthonormalize3D(i, j, k): [Vector3D, Vector3D, Vector3D]` - Gram-Schmidt orthonormalization
  - `checkBaseVectors3D(i, j, k): boolean` - Validate base vectors (not coplanar, non-zero)

**Tests**:
- Test all vector operations
- Test edge cases (zero vectors, parallel vectors)
- Test orthonormalization
- Test base vector validation
- Test numerical stability

**Commit**: `feat: add 3D vector math utilities`

---

### [ ] Step 16.5: Extend Workspace State for 3D Mode
**Task**: Add 3D mode support to workspace state and persistence.

**Implementation**:
- Extend `WorkspaceState` in `src/types/index.ts`:
  - `defaultMode: CoordinateMode` - Default coordinate mode for new frames
  - `camera3D?: CameraState` - 3D camera state (position, rotation, fov) - add structure
- Create `CameraState` type:
  ```typescript
  interface CameraState {
    position: Point3D
    target: Point3D
    up: Vector3D
    fov: number
    near: number
    far: number
  }
  ```
- Update workspace serialization/deserialization to handle 3D state
- Ensure backward compatibility: existing workspaces default to 2D mode
- Add migration logic for loading old workspaces

**Tests**:
- Test workspace state with 3D mode
- Test workspace serialization/deserialization
- Test backward compatibility with 2D workspaces
- Test migration of old workspace files

**Commit**: `feat: extend workspace state to support 3D mode`

---

### [ ] Step 16.6: Create 2D/3D Compatibility Layer
**Task**: Create utility functions to seamlessly convert between 2D and 3D representations.

**Implementation**:
- Create `src/utils/modeCompatibility.ts` with:
  - `point2DTo3D(point: Point2D, z?: number): Point3D` - Convert 2D point to 3D (default z=0)
  - `point3DTo2D(point: Point3D): Point2D` - Project 3D point to 2D (drop z)
  - `vector2DTo3D(vector: Vector2D, z?: number): Vector3D` - Convert 2D vector to 3D
  - `vector3DTo2D(vector: Vector3D): Vector2D` - Project 3D vector to 2D
  - `frame2DTo3D(frame: CoordinateFrame): CoordinateFrame` - Convert 2D frame to 3D representation
  - `ensure3D<T extends Point2D | Point3D>(point: T, mode: CoordinateMode): Point3D` - Ensure point is 3D
  - `ensure2D<T extends Point2D | Point3D>(point: T, mode: CoordinateMode): Point2D` - Ensure point is 2D
- Add helper to get base vectors based on mode:
  - `getBaseVectors(frame: CoordinateFrame): { i: Vector2D | Vector3D, j: Vector2D | Vector3D, k?: Vector3D }`
- Ensure all conversions preserve mathematical correctness

**Tests**:
- Test 2D to 3D conversions
- Test 3D to 2D projections
- Test frame conversions
- Test mode-aware point/vector handling
- Test that conversions are reversible where applicable

**Commit**: `feat: create 2D/3D compatibility layer for seamless mode switching`

---

**Status**: ⏳ **NOT STARTED** - Foundation for 3D support

