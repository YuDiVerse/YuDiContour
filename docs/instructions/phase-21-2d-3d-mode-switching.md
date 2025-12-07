# Phase 21: 2D/3D Frame Mode System with Maximize/Minimize

**See [00-introduction.md](00-introduction.md) for overview and development workflow.**

**Note**: This phase implements a redesigned 2D/3D mode system where the root coordinate system is always 2D, and frames can be 2D or 3D. Frames can be maximized to full-screen windowed mode and minimized back to grid view. Frame mode switching purges frame content.

---

## Frame Type System

The system supports three frame types:

1. **2D Frame**: Can be nested in other 2D frames or 3D viewport frames. Properties include all 2D frame properties (origin, baseI, baseJ, viewport controls).

2. **3D Viewport Frame**: Drawn on the main 2D grid. Contains a 3D world inside. Properties include:
   - Origin in 2D coordinates (x, y)
   - Viewport buttons: "Move to Origin" and "Reset Zoom"
   - 3D base vectors (baseI, baseJ, baseK)
   - 3D camera controls

3. **3D Frame**: Drawn inside a 3D viewport frame or nested in another 3D frame. Properties include:
   - Origin in 3D world coordinates (x, y, z)
   - 3D base vectors (baseI, baseJ, baseK)
   - No viewport buttons (uses parent viewport)

---

### [ ] Step 21.1: Update Frame Type System and Data Structure

**Task**: Extend frame data structure to support frame types and maximize/minimize state.

**Implementation**:
- Update `CoordinateFrame` interface in `src/types/index.ts`:
  - Add `frameType: '2d' | '3d-viewport' | '3d'` field
  - Add `isMaximized: boolean` field (default: false)
  - Add `maximizedViewport?: ViewportState` field (stores viewport state when minimized)
  - Ensure backward compatibility (default `frameType` based on `mode` and `parentFrameId`)
- Update frame creation logic in `src/hooks/useCanvasDrawing.ts`:
  - Determine frame type based on context:
    - If drawn on 2D root grid and mode is 3D → `'3d-viewport'`
    - If drawn inside 3D viewport frame → `'3d'`
    - Otherwise → `'2d'`
  - Set appropriate properties based on frame type
- Update workspace state migration:
  - Migrate existing frames to new frame type system
  - Infer frame type from existing frame properties

**Tests**:
- Test frame type determination during creation
- Test frame type persistence
- Test workspace migration from old format
- Test frame type inference for existing frames

**Commit**: `feat: add frame type system (2d, 3d-viewport, 3d) and maximize state`

---

### [ ] Step 21.2: Implement Frame Mode Switching with Content Purge

**Task**: Allow switching frame mode (2D ↔ 3D) with content purging.

**Implementation**:
- Create `src/utils/frameModeSwitching.ts`:
  - `switchFrameMode(frame: CoordinateFrame, newMode: '2d' | '3d'): CoordinateFrame`:
    - Validate mode switch is allowed (e.g., 3D frame can't become 2D if parent is 3D)
    - Clear all frame content (vectors, functions, plots, surfaces, etc.)
    - Update frame type if needed
    - Reset frame viewport to defaults
    - Preserve frame structure (origin, base vectors, bounds)
    - Update base vectors if switching from 2D to 3D (add baseK) or 3D to 2D (remove baseK)
- Add mode switch UI in `src/components/PropertiesPanel.tsx`:
  - Add mode toggle button/selector in frame properties
  - Show confirmation dialog before switching (warn about content purge)
  - Update frame type display based on current mode
- Update `useWorkspace` hook:
  - Add `switchFrameMode(frameId: string, newMode: '2d' | '3d')` method
  - Handle mode switch validation
  - Persist state after mode switch

**Tests**:
- Test mode switching from 2D to 3D
- Test mode switching from 3D to 2D
- Test content is purged on mode switch
- Test frame structure is preserved
- Test mode switch validation
- Test confirmation dialog

**Commit**: `feat: implement frame mode switching with content purge`

---

### [ ] Step 21.3: Implement Frame Maximize/Minimize Functionality

**Task**: Allow frames to be maximized to full-screen windowed mode and minimized back to grid view.

**Implementation**:
- Create `src/components/MaximizedFrameView.tsx`:
  - Full-screen overlay component that shows maximized frame
  - Visual indicators showing this is windowed full-screen mode:
    - Window border/chrome styling
    - Title bar with frame name/type
    - Minimize button (animated)
    - Subtle backdrop overlay
  - Render frame content in maximized view
  - Handle frame interactions in maximized mode
- Add maximize/minimize state management:
  - Update `useWorkspace` hook:
    - Add `maximizedFrameId: string | null` to workspace state
    - Add `maximizeFrame(frameId: string)` method
    - Add `minimizeFrame()` method
    - Store minimized viewport state in frame
  - Persist maximize state in workspace
- Add maximize/minimize buttons:
  - In frame properties panel: "Maximize" button
  - In maximized view: "Minimize" button (in title bar)
  - Keyboard shortcut: F11 to maximize/minimize selected frame
- Implement animations:
  - Use CSS transitions or Framer Motion for smooth maximize/minimize
  - Animate frame expanding from grid position to full screen
  - Animate frame collapsing from full screen to grid position
  - Duration: ~300-400ms for smooth feel

**Tests**:
- Test frame maximization
- Test frame minimization
- Test maximize state persistence
- Test animations are smooth
- Test keyboard shortcut
- Test frame interactions in maximized mode
- Test multiple frames (only one can be maximized at a time)

**Commit**: `feat: implement frame maximize/minimize with animations`

---

### [ ] Step 21.4: Update Frame Properties Panel for Frame Types

**Task**: Update properties panel to reflect frame type and show appropriate controls.

**Implementation**:
- Update `src/components/PropertiesPanel.tsx`:
  - Add frame type indicator/badge at top of panel
  - Show frame type-specific properties:
    - **2D Frame**: 
      - Origin (x, y)
      - Base I (2D)
      - Base J (2D)
      - Viewport controls (pan, zoom)
      - Mode toggle (2D ↔ 3D)
    - **3D Viewport Frame**:
      - Origin in 2D coordinates (x, y) - displayed prominently
      - Base I, Base J, Base K (3D)
      - Viewport buttons section:
        - "Move to Origin" button (resets camera to frame origin)
        - "Reset Zoom" button (resets zoom to default)
      - 3D camera controls
      - Mode toggle (3D viewport ↔ 2D)
    - **3D Frame**:
      - Origin in 3D coordinates (x, y, z)
      - Base I, Base J, Base K (3D)
      - No viewport buttons (uses parent viewport)
      - Mode toggle (3D ↔ 2D, if parent allows)
  - Add mode toggle UI:
    - Dropdown or toggle button
    - Show current mode
    - Show confirmation dialog before switching
  - Add maximize/minimize button:
    - "Maximize" when minimized
    - "Minimize" when maximized
    - Show frame type in tooltip
- Update property validation:
  - Validate inputs based on frame type
  - Show appropriate error messages

**Tests**:
- Test properties panel shows correct fields for each frame type
- Test viewport buttons appear only for 3D viewport frames
- Test mode toggle works correctly
- Test property validation
- Test maximize/minimize button

**Commit**: `feat: update frame properties panel for frame types`

---

### [ ] Step 21.5: Implement 3D Viewport Frame Viewport Controls

**Task**: Add "Move to Origin" and "Reset Zoom" buttons for 3D viewport frames.

**Implementation**:
- Create `src/utils/viewportControls3D.ts`:
  - `moveCameraToOrigin(frame: CoordinateFrame, camera: CameraState): CameraState`:
    - Calculate frame origin in world coordinates
    - Set camera target to frame origin
    - Adjust camera position to maintain view angle
    - Return updated camera state
  - `resetViewportZoom(frame: CoordinateFrame, viewport: ViewportState): ViewportState`:
    - Reset frame viewport zoom to default (1.0)
    - Preserve camera position and target
    - Return updated viewport state
- Update `src/components/PropertiesPanel.tsx`:
  - Add viewport controls section for 3D viewport frames
  - Add "Move to Origin" button:
    - Calls `moveCameraToOrigin`
    - Updates frame viewport camera
    - Provides visual feedback
  - Add "Reset Zoom" button:
    - Calls `resetViewportZoom`
    - Updates frame viewport zoom
    - Provides visual feedback
- Update frame viewport change handler:
  - Ensure viewport changes are properly saved
  - Update 3D camera state correctly

**Tests**:
- Test "Move to Origin" button
- Test "Reset Zoom" button
- Test camera moves correctly to origin
- Test zoom resets correctly
- Test viewport state is persisted
- Test buttons only appear for 3D viewport frames

**Commit**: `feat: add viewport controls for 3D viewport frames`

---

### [ ] Step 21.6: Update Frame Drawing Logic for Frame Types

**Task**: Update frame drawing to create correct frame type based on context.

**Implementation**:
- Update `src/hooks/useCanvasDrawing.ts`:
  - Determine frame type during creation:
    - Check if drawing on 2D root grid
    - Check if drawing inside 3D viewport frame
    - Check parent frame type
    - Set appropriate frame type
  - Set frame properties based on type:
    - 3D viewport frame: origin in 2D, 3D base vectors
    - 3D frame: origin in 3D, 3D base vectors
    - 2D frame: origin in 2D, 2D base vectors
- Update `src/components/Canvas.tsx` and `src/components/Canvas3D.tsx`:
  - Handle frame drawing in appropriate context
  - Validate frame type based on drawing context
  - Show appropriate visual feedback during drawing
- Update frame creation validation:
  - Prevent invalid frame type combinations
  - Show error messages for invalid frame creation

**Tests**:
- Test frame creation on 2D root grid
- Test frame creation inside 3D viewport frame
- Test frame creation inside 2D frame
- Test frame type is set correctly
- Test invalid frame creation is prevented

**Commit**: `feat: update frame drawing logic for frame types`

---

### [ ] Step 21.7: Ensure Root Coordinate System is Always 2D

**Task**: Ensure the root coordinate system is always 2D, and 3D frames are only created inside 3D viewport frames.

**Implementation**:
- Update `src/components/CanvasRenderer.tsx`:
  - Always render 2D canvas as root
  - Remove global 3D mode toggle
  - Ensure root viewport is always 2D
- Update workspace initialization:
  - Set root viewport to 2D mode
  - Remove defaultMode from workspace (or set to '2d')
  - Ensure backward compatibility
- Update frame rendering:
  - 2D frames render in 2D canvas
  - 3D viewport frames render 3D content in 2D canvas (as viewport)
  - 3D frames render inside 3D viewport frames
- Update frame drawing validation:
  - Prevent creating 3D frames on 2D root grid (must create 3D viewport frame first)
  - Show helpful error messages

**Tests**:
- Test root coordinate system is always 2D
- Test 3D viewport frames can be created on 2D root
- Test 3D frames can only be created inside 3D viewport frames
- Test 2D frames can be created anywhere
- Test backward compatibility

**Commit**: `feat: ensure root coordinate system is always 2D`

---

### [ ] Step 21.8: Add Visual Design Elements for Maximized Frames

**Task**: Create polished visual design for maximized frame view.

**Implementation**:
- Design maximized frame window:
  - Window border with subtle shadow
  - Title bar with:
    - Frame name/type indicator
    - Frame type badge (2D, 3D Viewport, 3D)
    - Minimize button (animated)
  - Backdrop overlay (semi-transparent, blurred)
  - Window chrome styling (consistent with app design)
- Add visual indicators:
  - Show frame type in title bar
  - Show frame hierarchy (if nested)
  - Add subtle animation on maximize/minimize
  - Add hover effects on buttons
- Ensure design consistency:
  - Use existing color scheme
  - Use existing border/background styles
  - Match existing button styles
  - Use existing typography

**Tests**:
- Test maximized frame visual design
- Test title bar displays correctly
- Test backdrop overlay
- Test animations are smooth
- Test design consistency

**Commit**: `feat: add visual design elements for maximized frames`

---

### [ ] Step 21.9: Persist Frame State (Maximize, Mode, Type)

**Task**: Ensure all frame state is persisted in workspace.

**Implementation**:
- Update `src/hooks/useWorkspace.ts`:
  - Persist `maximizedFrameId` in workspace state
  - Persist frame `isMaximized` state
  - Persist frame `frameType`
  - Persist `maximizedViewport` state
- Update workspace loading:
  - Load maximize state on workspace load
  - Restore maximized frame if workspace was saved with maximized frame
  - Handle migration from old workspace format
- Update workspace export/import:
  - Include all frame state in export
  - Validate frame state on import
  - Handle missing fields gracefully

**Tests**:
- Test maximize state persistence
- Test frame type persistence
- Test mode persistence
- Test workspace loading with maximized frame
- Test workspace export/import
- Test migration from old format

**Commit**: `feat: persist frame state (maximize, mode, type)`

---

### [ ] Step 21.10: Update Frame Rendering for Frame Types

**Task**: Update frame rendering to handle different frame types correctly.

**Implementation**:
- Update `src/utils/frameDrawing.ts`:
  - Handle 2D frame rendering (existing logic)
  - Handle 3D viewport frame rendering (render 3D content in 2D canvas)
  - Skip rendering 3D frames in 2D canvas (they render in 3D viewport)
- Update `src/utils/frameDrawing3D.ts`:
  - Handle 3D viewport frame rendering (render as 3D viewport)
  - Handle 3D frame rendering (render inside 3D viewport)
  - Handle nested 3D frames
- Update frame selection:
  - Handle selection of different frame types
  - Show appropriate properties panel based on frame type
- Update frame interaction:
  - Handle interactions for each frame type
  - Prevent invalid interactions

**Tests**:
- Test 2D frame rendering
- Test 3D viewport frame rendering
- Test 3D frame rendering
- Test nested frame rendering
- Test frame selection
- Test frame interactions

**Commit**: `feat: update frame rendering for frame types`

---

**Status**: ⏳ **NOT STARTED** - Frame type system with maximize/minimize
