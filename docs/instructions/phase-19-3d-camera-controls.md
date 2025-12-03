# Phase 19: 3D Camera Controls and Viewport

**See [00-introduction.md](00-introduction.md) for overview and development workflow.**

**Note**: This phase implements camera controls for 3D navigation. The camera system should support both background (global) camera and frame-level cameras for independent frame navigation.

**Testing Note**: Use the temporary 3D mode access method from Phase 17 (Step 17.3a) to test camera controls. This allows incremental testing before the full mode switching UI is implemented in Phase 21.

---

### [ ] Step 19.1: Implement Orbit Camera Controls
**Task**: Add orbit controls for rotating the camera around a target point.

**Implementation**:
- Create `src/utils/camera3D.ts`:
  - `createOrbitControls(camera, domElement, options)` - Create orbit controls
  - Use Three.js OrbitControls or implement custom:
    - Left-click drag: rotate camera around target
    - Right-click drag: pan camera (translate target)
    - Mouse wheel: zoom in/out
    - Touch gestures: support mobile
  - Configure controls:
    - Min/max distance (zoom limits)
    - Rotation limits (optional)
    - Damping for smooth movement
    - Auto-rotate (optional)
- Integrate controls into `Canvas3D` component
- Update camera state on control changes

**Tests**:
- Test orbit rotation
- Test camera panning
- Test camera zooming
- Test touch gestures
- Test control limits
- Test smooth movement

**Commit**: `feat: implement orbit camera controls for 3D navigation`

---

### [ ] Step 19.2: Implement Camera State Management
**Task**: Manage camera state (position, target, rotation) and persistence.

**Implementation**:
- Extend `CameraState` interface (from Phase 16):
  - `position: Point3D` - Camera position
  - `target: Point3D` - Look-at target
  - `up: Vector3D` - Up vector (default [0,1,0])
  - `fov: number` - Field of view (degrees)
  - `near: number` - Near clipping plane
  - `far: number` - Far clipping plane
- Create camera state management:
  - `updateCameraState(camera, state: CameraState)` - Update camera from state
  - `getCameraState(camera): CameraState` - Get current camera state
  - `resetCamera(camera, defaultState?)` - Reset camera to default
  - `interpolateCamera(camera, from: CameraState, to: CameraState, t)` - Smooth camera transitions
- Persist camera state in workspace
- Support camera presets (front, back, top, bottom, left, right views)

**Tests**:
- Test camera state management
- Test camera state persistence
- Test camera reset
- Test camera interpolation
- Test camera presets

**Commit**: `feat: implement camera state management and persistence`

---

### [ ] Step 19.3: Add Camera Control UI
**Task**: Create UI controls for camera manipulation.

**Implementation**:
- Create `src/components/CameraControls3D.tsx`:
  - Camera preset buttons (front, back, top, bottom, left, right, isometric)
  - Reset camera button
  - Camera info display (position, target, distance)
  - FOV slider
  - Projection toggle (perspective/orthographic)
- Add camera controls to toolbar or side panel
- Show/hide based on 3D mode
- Update camera in real-time as user adjusts controls

**Tests**:
- Test camera preset buttons
- Test camera reset
- Test FOV slider
- Test projection toggle
- Test camera info display
- Test UI visibility based on mode

**Commit**: `feat: add camera control UI for 3D mode`

---

### [ ] Step 19.4: Implement Frame-Level Camera Controls
**Task**: Support independent camera controls for each frame.

**Implementation**:
- Extend frame viewport to include camera state:
  - Each frame maintains its own `camera3D` state
  - Frame camera is independent of background camera
  - Frame camera controls only active when frame is selected
- Implement frame camera controls:
  - When frame is selected, camera controls affect frame camera
  - Frame camera orbits around frame center (or frame target)
  - Frame camera respects frame bounds (optional constraint)
- Update frame camera on control changes
- Persist frame camera state in frame data

**Tests**:
- Test frame camera independence
- Test frame camera controls
- Test frame camera persistence
- Test switching between frames (camera state preserved)
- Test nested frame cameras

**Commit**: `feat: implement frame-level camera controls for independent frame navigation`

---

### [ ] Step 19.5: Implement Viewport Synchronization
**Task**: Synchronize camera state between 2D and 3D modes when possible.

**Implementation**:
- When switching from 2D to 3D:
  - Initialize 3D camera to view 2D plane (z=0) from above
  - Preserve pan/zoom information where possible
  - Set reasonable default camera position
- When switching from 3D to 2D:
  - Project 3D view to 2D (orthographic projection)
  - Preserve visible region
  - Set 2D pan/zoom to match 3D view
- Create viewport conversion utilities:
  - `viewport2DTo3D(viewport2D): CameraState` - Convert 2D viewport to 3D camera
  - `camera3DTo2D(camera3D): ViewportState` - Convert 3D camera to 2D viewport
- Ensure smooth transitions between modes

**Tests**:
- Test 2D to 3D viewport conversion
- Test 3D to 2D viewport conversion
- Test mode switching preserves view
- Test smooth transitions
- Test edge cases (extreme zoom, rotation)

**Commit**: `feat: implement viewport synchronization between 2D and 3D modes`

---

### [ ] Step 19.6: Add Camera Animation and Transitions
**Task**: Add smooth camera animations for better UX.

**Implementation**:
- Create `src/utils/cameraAnimation.ts`:
  - `animateCameraTo(camera, targetState: CameraState, duration, easing?)` - Animate camera to state
  - `flyTo(camera, target: Point3D, duration)` - Fly camera to point
  - `orbitTo(camera, angleX, angleY, distance, duration)` - Animate orbit
  - Support easing functions (ease-in, ease-out, ease-in-out)
- Add animation controls:
  - Animate to preset views
  - Animate to frame center
  - Animate to selected object
- Cancel animations on user input
- Smooth transitions when switching modes

**Tests**:
- Test camera animations
- Test animation cancellation
- Test easing functions
- Test animation performance
- Test smooth mode transitions

**Commit**: `feat: add camera animation and smooth transitions`

---

**Status**: ⏳ **NOT STARTED** - 3D navigation and camera

