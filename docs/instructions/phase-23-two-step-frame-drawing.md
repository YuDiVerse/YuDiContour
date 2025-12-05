# Phase 23: Two-Step Frame Drawing in 3D

**See [00-introduction.md](00-introduction.md) for overview and development workflow.**

**Note**: This phase redesigns frame drawing to use a two-step approach that is more intuitive in 3D space. Instead of drawing a rectangle, users select an origin point, then define the first base vector by dragging.

---

## Overview

### Current Problem
- Drawing rectangles in 3D space is confusing and error-prone
- Coordinate conversions between screen, 3D world, and frame space are complex
- Touch drawing doesn't match where users touch
- Mixing 3D world coordinates with 2D frame coordinates causes bugs

### Proposed Solution
A two-step drawing process:
1. **Step 1**: Click to select origin point on the ground plane (with visual feedback)
2. **Step 2**: Drag to define the first base vector (baseI) from the origin
3. **Completion**: Frame is created with:
   - Origin at the selected point
   - BaseI vector from origin to second point
   - BaseJ and BaseK inherited from parent frame (or defaults)

### Benefits
- ✅ Intuitive: Users explicitly define origin and direction
- ✅ Visual feedback at each step
- ✅ Works naturally in both 2D and 3D modes
- ✅ Avoids complex coordinate conversions during drawing
- ✅ Clear relationship between user input and frame creation

---

## Interaction Flow

### Step 1: Origin Selection

**User Action**: Click/touch on canvas

**System Behavior**:
1. Detect click/touch position
2. Project to appropriate plane:
   - If inside a parent frame: project to that frame's plane (spanned by baseI-baseJ, where w=0 in frame coordinates)
   - If in root space: project to ground plane (spanned by baseI-baseK vectors, typically the XZ plane in world coordinates)
3. Show visual feedback:
   - Highlight the selected point
   - Show a small sphere/marker at the projected location
   - Display coordinates in a tooltip or status bar
   - Show cancel button overlay (especially important for touch screens)
4. Store the origin point in the appropriate coordinate system:
   - If parent frame: store in parent frame coordinates
   - If root: store in root world coordinates

**Visual Feedback**:
- Origin marker (sphere or crosshair) at selected point
- Coordinate display showing (x, y) or (x, y, z)
- Optional: Grid highlight showing the plane being drawn on

**State**: `drawingState = 'selectingOrigin'`

---

### Step 2: Base Vector Definition

**User Action**: Mouse up (completes origin selection), then click and drag

**System Behavior**:
1. On mouse up after origin selection:
   - Lock the origin point
   - Enter "definingBaseVector" state
   - Show a visual vector from origin to current mouse position
2. On mouse move:
   - Project current mouse position to the same plane as origin
   - Calculate vector from origin to projected point
   - Update visual feedback:
     - Arrow/line from origin to current point
     - Show vector magnitude and direction
     - Show angle relative to parent frame's baseI (if applicable)
3. On mouse up:
   - Lock the baseI vector
   - Calculate baseJ and baseK:
     - **If parent frame exists**:
       - BaseJ: Inherit from parent's baseJ (normalized and scaled to match baseI magnitude)
       - BaseK: Inherit from parent's baseK (for 3D mode)
     - **If root space**:
       - BaseJ: Inherit from root's baseJ vector (which is already perpendicular to root's baseI in the ground plane)
       - BaseK: Inherit from root's baseK vector (typically [0, 0, 1] for 3D)
   - Create the frame
   - Exit drawing mode

**Visual Feedback**:
- Arrow/line from origin to current mouse position
- Vector magnitude display
- Optional: Preview of the frame grid that will be created
- Optional: Angle indicator showing rotation from parent's baseI

**State**: `drawingState = 'definingBaseVector'`

**Cancel Option**: 
- ESC key (desktop)
- Cancel overlay button (visible for all devices, especially important for touch screens)

---

## Technical Implementation

### State Management

```typescript
type DrawingState = 
  | 'idle'
  | 'selectingOrigin'
  | 'definingBaseVector'

interface DrawingStateData {
  state: DrawingState
  origin: Point2D | Point3D | null  // In parent frame or root coordinates
  originScreen: Point2D | null      // Screen coordinates for visual feedback
  currentPoint: Point2D | Point3D | null  // Current mouse position in same space as origin
  currentPointScreen: Point2D | null
  parentFrame: CoordinateFrame | null
  planeNormal: Point3D | null  // For 3D: normal of the drawing plane
}
```

### Coordinate System Strategy

**Key Principle**: Work in the parent frame's coordinate system (or root) throughout drawing, only convert to frame coordinates when creating the frame.

**For Parent Frame Drawing**:
1. Project screen point to parent frame's plane (baseI-baseJ plane)
2. Convert intersection point to parent frame coordinates (u, v, w)
3. Store origin in parent frame coordinates
4. Calculate baseI vector in parent frame coordinates
5. When creating frame, convert to new frame's coordinate system

**For Root Space Drawing**:
1. Project screen point to ground plane (spanned by baseI-baseK vectors, typically XZ plane where y=0 in world coordinates)
2. Store origin in root world coordinates
3. Calculate baseI vector in root world coordinates (lies in the ground plane)
4. When creating frame, use root coordinates directly

### Projection Functions

#### For Parent Frame Drawing

```typescript
function projectToFramePlane(
  screenPoint: Point2D,
  frame: CoordinateFrame,
  camera: CameraState,
  canvasWidth: number,
  canvasHeight: number
): Point3D {
  // Use ray-plane intersection
  // Plane: frame's baseI-baseJ plane (w=0 in frame coordinates)
  // Return point in parent frame coordinates
}
```

#### For Root Space Drawing

```typescript
function projectToGroundPlane(
  screenPoint: Point2D,
  camera: CameraState,
  canvasWidth: number,
  canvasHeight: number
): Point3D {
  // Use ray-plane intersection
  // Plane: Spanned by baseI-baseK vectors (typically XZ plane, y=0 in world coordinates)
  // The ground plane is the plane where the root frame's baseI and baseK vectors lie
  // For default root frame: baseI = [1, 0, 0], baseK = [0, 0, 1], so plane is y=0
  // Return point in world coordinates
}
```

### Base Vector Calculation

#### When Parent Frame Exists

```typescript
function calculateBaseVectorsFromParent(
  origin: Point3D,  // In parent frame coordinates
  baseIVector: Point3D,  // Vector in parent frame coordinates (user-defined)
  parentFrame: CoordinateFrame
): { baseI: Point3D, baseJ: Point3D, baseK: Point3D } {
  // baseI: Normalize the user-defined vector
  const baseI = normalize3D(baseIVector)
  const baseIMagnitude = magnitude3D(baseIVector)
  
  // baseJ: Inherit from parent's baseJ vector
  // Parent's baseJ is already perpendicular to parent's baseI in the parent's plane
  // Scale parent's baseJ to match the magnitude of the user-defined baseI
  const { j: parentBaseJ } = getBaseVectors3D(parentFrame)
  const baseJ = scale3D(normalize3D(parentBaseJ), baseIMagnitude)
  
  // baseK: Inherit from parent's baseK vector
  const baseK = parentFrame.baseK || [0, 0, 1]
  
  return { baseI, baseJ, baseK }
}
```

**Note**: When drawing inside a parent frame, we inherit baseJ and baseK from the parent frame. The parent frame's base vectors are already properly oriented (baseJ is perpendicular to baseI in the parent's plane). We only scale baseJ to match the magnitude of the user-defined baseI vector.

#### When Root Space

```typescript
function calculateBaseVectorsFromRoot(
  baseIVector: Point3D,  // Vector in world coordinates (user-defined)
  rootBaseI: Point3D,    // Root frame's baseI vector (typically [1, 0, 0])
  rootBaseJ: Point3D,     // Root frame's baseJ vector (typically [0, 1, 0])
  rootBaseK: Point3D      // Root frame's baseK vector (typically [0, 0, 1])
): { baseI: Point3D, baseJ: Point3D, baseK: Point3D } {
  // baseI: Normalize the user-defined vector
  const baseI = normalize3D(baseIVector)
  const baseIMagnitude = magnitude3D(baseIVector)
  
  // baseJ: Inherit from root's baseJ vector
  // Root's baseJ is already perpendicular to root's baseI in the ground plane
  // (The ground plane is spanned by root's baseI-baseK vectors)
  // Scale root's baseJ to match the magnitude of the user-defined baseI
  const baseJ = scale3D(normalize3D(rootBaseJ), baseIMagnitude)
  
  // baseK: Inherit from root's baseK vector
  const baseK = rootBaseK
  
  return { baseI, baseJ, baseK }
}
```

**Note**: The root frame has default orthogonal base vectors:
- `rootBaseI = [1, 0, 0]` (X-axis)
- `rootBaseJ = [0, 1, 0]` (Y-axis, perpendicular to baseI in the ground plane)
- `rootBaseK = [0, 0, 1]` (Z-axis)

When drawing in root space, we inherit baseJ and baseK from the root, ensuring consistency with the root coordinate system. The user only defines baseI, and baseJ/baseK are taken from the root where they are already properly oriented.

---

## Visual Feedback Implementation

### Origin Selection Feedback

**Component**: `OriginMarker3D`

```typescript
function createOriginMarker(
  position: Point3D,
  parentFrame: CoordinateFrame | null,
  camera: CameraState
): THREE.Group {
  // Create a small sphere or crosshair at the origin
  // Color: Highlight color (e.g., yellow or white)
  // Size: Fixed screen size (billboard) or world size
  // Optional: Show coordinate text label
}
```

### Cancel Drawing Overlay

**Component**: `DrawingCancelOverlay`

**Purpose**: Provide a way for users (especially on touch screens) to cancel the drawing operation at any point.

**Implementation**:
- Show a cancel button overlay when drawing state is active (`selectingOrigin` or `definingBaseVector`)
- Position: Top-right corner of canvas, or floating above the drawing area
- Style: Prominent button with "Cancel" or "×" icon
- Behavior:
  - Clicking/tapping cancel button exits drawing mode
  - Also responds to ESC key press (desktop)
  - Clears all drawing state
  - Returns to idle state

**UI Requirements**:
- Visible on all screen sizes (especially important for touch devices)
- High contrast for visibility
- Non-intrusive but easily accessible
- Optional: Show keyboard shortcut hint (ESC) for desktop users

```typescript
function DrawingCancelOverlay({ 
  onCancel, 
  isVisible 
}: { 
  onCancel: () => void
  isVisible: boolean 
}) {
  if (!isVisible) return null
  
  return (
    <div className="absolute top-4 right-4 z-50">
      <button
        onClick={onCancel}
        onTouchEnd={onCancel}
        className="px-4 py-2 bg-red-500 text-white rounded-lg shadow-lg hover:bg-red-600 active:bg-red-700"
        aria-label="Cancel drawing"
      >
        Cancel (ESC)
      </button>
    </div>
  )
}
```

### Base Vector Feedback

**Component**: `BaseVectorPreview3D`

```typescript
function createBaseVectorPreview(
  origin: Point3D,
  endPoint: Point3D,
  parentFrame: CoordinateFrame | null,
  camera: CameraState
): THREE.Group {
  // Create an arrow from origin to endPoint
  // Use createArrow3D with appropriate thickness
  // Color: BaseI color (e.g., red)
  // Optional: Show magnitude and angle
  // Optional: Show preview grid
}
```

### Preview Grid (Optional)

**Component**: `FramePreviewGrid3D`

```typescript
function createFramePreviewGrid(
  origin: Point3D,
  baseI: Point3D,
  baseJ: Point3D,
  parentFrame: CoordinateFrame | null
): THREE.Group {
  // Show a preview of what the frame grid will look like
  // Use same logic as createFrameGrid3D but with preview colors
  // Helps user understand the frame orientation before creation
}
```

---

## Code Structure Changes

### Updated `useCanvasDrawing` Hook

```typescript
interface DrawingStateData {
  state: DrawingState
  origin: Point2D | Point3D | null
  originScreen: Point2D | null
  currentPoint: Point2D | Point3D | null
  currentPointScreen: Point2D | null
  parentFrame: CoordinateFrame | null
  planeNormal: Point3D | null
}

export function useCanvasDrawing({
  isDrawing,
  viewport,
  frames,
  onFrameCreated,
}: UseCanvasDrawingProps) {
  const [drawingState, setDrawingState] = useState<DrawingStateData>({
    state: 'idle',
    origin: null,
    originScreen: null,
    currentPoint: null,
    currentPointScreen: null,
    parentFrame: null,
    planeNormal: null,
  })

  const handleMouseDown = useCallback((
    screenX: number,
    screenY: number,
    canvasWidth: number,
    canvasHeight: number
  ) => {
    if (!isDrawing) return

    if (drawingState.state === 'idle') {
      // Step 1: Start origin selection
      const parentFrame = findParentFrame(screenX, screenY, canvasWidth, canvasHeight)
      const origin = projectToPlane(screenX, screenY, parentFrame, viewport, canvasWidth, canvasHeight)
      
      setDrawingState({
        state: 'selectingOrigin',
        origin,
        originScreen: [screenX, screenY],
        currentPoint: null,
        currentPointScreen: null,
        parentFrame,
        planeNormal: parentFrame ? getFramePlaneNormal(parentFrame) : [0, 0, 1],
      })
    } else if (drawingState.state === 'selectingOrigin') {
      // Step 2: Start base vector definition
      setDrawingState(prev => ({
        ...prev,
        state: 'definingBaseVector',
      }))
    }
  }, [isDrawing, drawingState, viewport, frames])

  const handleMouseMove = useCallback((
    screenX: number,
    screenY: number,
    canvasWidth: number,
    canvasHeight: number
  ) => {
    if (!isDrawing) return

    if (drawingState.state === 'selectingOrigin') {
      // Update visual feedback for origin selection
      const currentPoint = projectToPlane(
        screenX, 
        screenY, 
        drawingState.parentFrame, 
        viewport, 
        canvasWidth, 
        canvasHeight
      )
      setDrawingState(prev => ({
        ...prev,
        currentPoint,
        currentPointScreen: [screenX, screenY],
      }))
    } else if (drawingState.state === 'definingBaseVector') {
      // Update base vector preview
      const currentPoint = projectToPlane(
        screenX,
        screenY,
        drawingState.parentFrame,
        viewport,
        canvasWidth,
        canvasHeight
      )
      setDrawingState(prev => ({
        ...prev,
        currentPoint,
        currentPointScreen: [screenX, screenY],
      }))
    }
  }, [isDrawing, drawingState, viewport])

  const handleMouseUp = useCallback((
    screenX: number,
    screenY: number,
    canvasWidth: number,
    canvasHeight: number
  ) => {
    if (!isDrawing) return

    if (drawingState.state === 'selectingOrigin') {
      // Lock origin, move to base vector definition
      setDrawingState(prev => ({
        ...prev,
        state: 'definingBaseVector',
      }))
    } else if (drawingState.state === 'definingBaseVector') {
      // Complete frame creation
      if (drawingState.origin && drawingState.currentPoint) {
        createFrameFromDrawing(drawingState, viewport, frames, onFrameCreated)
      }
      
      // Reset drawing state
      setDrawingState({
        state: 'idle',
        origin: null,
        originScreen: null,
        currentPoint: null,
        currentPointScreen: null,
        parentFrame: null,
        planeNormal: null,
      })
      
      if (onDrawingModeChange) {
        onDrawingModeChange(false)
      }
    }
  }, [isDrawing, drawingState, viewport, frames, onFrameCreated, onDrawingModeChange])

  return {
    drawingState,
    handleMouseDown,
    handleMouseMove,
    handleMouseUp,
  }
}
```

### New Helper Functions

```typescript
// Project screen point to appropriate plane
function projectToPlane(
  screenX: number,
  screenY: number,
  parentFrame: CoordinateFrame | null,
  viewport: ViewportState,
  canvasWidth: number,
  canvasHeight: number
): Point3D {
  if (parentFrame && viewport.camera3D) {
    return projectToFramePlane([screenX, screenY], parentFrame, viewport.camera3D, canvasWidth, canvasHeight)
  } else if (viewport.camera3D) {
    return projectToGroundPlane([screenX, screenY], viewport.camera3D, canvasWidth, canvasHeight)
  } else {
    // 2D mode: use existing screenToWorld
    const worldPoint = screenToWorld(screenX, screenY, viewport, canvasWidth, canvasHeight)
    return [worldPoint[0], worldPoint[1], 0]
  }
}

// Get plane normal for a frame
function getFramePlaneNormal(frame: CoordinateFrame): Point3D {
  const { i: baseI, j: baseJ } = getBaseVectors3D(frame)
  return cross3D(baseI, baseJ)  // Normal to the frame's plane
}

// Create frame from drawing state
function createFrameFromDrawing(
  drawingState: DrawingStateData,
  viewport: ViewportState,
  frames: CoordinateFrame[],
  onFrameCreated: (frame: CoordinateFrame, parentFrameId: string | null) => void
) {
  if (!drawingState.origin || !drawingState.currentPoint) return

  // Calculate baseI vector
  const baseIVector = subtract3D(drawingState.currentPoint, drawingState.origin)
  const baseIMagnitude = magnitude3D(baseIVector)
  
  if (baseIMagnitude < 0.001) {
    // Vector too small, cancel frame creation
    return
  }

  // Calculate all base vectors
  let baseI: Point3D
  let baseJ: Point3D
  let baseK: Point3D

  if (drawingState.parentFrame) {
    const result = calculateBaseVectorsFromParent(
      drawingState.origin,
      baseIVector,
      drawingState.parentFrame
    )
    baseI = result.baseI
    baseJ = result.baseJ
    baseK = result.baseK
  } else {
    // Root space: inherit base vectors from root frame
    // Root frame has default orthogonal base vectors: baseI=[1,0,0], baseJ=[0,1,0], baseK=[0,0,1]
    const rootBaseI: Point3D = [1, 0, 0]
    const rootBaseJ: Point3D = [0, 1, 0]  // Already perpendicular to rootBaseI in ground plane
    const rootBaseK: Point3D = [0, 0, 1]
    
    const result = calculateBaseVectorsFromRoot(baseIVector, rootBaseI, rootBaseJ, rootBaseK)
    baseI = result.baseI
    baseJ = result.baseJ
    baseK = result.baseK
  }

  // Create frame bounds (will be calculated from base vectors)
  // For now, use a default size based on baseI magnitude
  const frameSize = baseIMagnitude * 5  // 5 units in each direction
  const bounds: FrameBounds = {
    minX: -frameSize,
    maxX: frameSize,
    minY: -frameSize,
    maxY: frameSize,
  }

  // Create the frame
  const frameId = generateId()
  const parentFrameId = drawingState.parentFrame?.id || null

  const newFrame: CoordinateFrame = {
    id: frameId,
    origin: [drawingState.origin[0], drawingState.origin[1]],
    origin3D: viewport.camera3D ? drawingState.origin : undefined,
    baseI: [baseI[0], baseI[1]],
    baseJ: [baseJ[0], baseJ[1]],
    baseI3D: viewport.camera3D ? baseI : undefined,
    baseJ3D: viewport.camera3D ? baseJ : undefined,
    baseK: viewport.camera3D ? baseK : undefined,
    mode: viewport.camera3D ? '3d' : '2d',
    bounds,
    viewport: {
      x: 0,
      y: 0,
      zoom: 1,
      gridStep: 1,
    },
    // ... other frame properties
  }

  onFrameCreated(newFrame, parentFrameId)
}
```

---

## Edge Cases and Considerations

### 1. Minimum Vector Length
- If baseI vector is too small (< 0.001), cancel frame creation
- Show warning message to user

### 2. Vector Parallel to Parent's BaseJ
- If baseI is parallel to parent's baseJ, baseJ calculation may fail
- Use cross product to ensure orthogonality
- Fallback to perpendicular vector in the plane

### 3. Drawing Outside Viewport
- Handle mouse/touch events outside canvas bounds
- Cancel drawing if mouse leaves canvas during origin selection
- Allow continuation if mouse leaves during base vector definition

### 4. Touch Screen Support
- Same two-step process for touch
- Use touch events instead of mouse events
- Handle multi-touch (ignore if > 1 touch during drawing)
- **Critical**: Show cancel overlay button for touch screens (no ESC key available)
- Ensure cancel button is large enough for easy tapping
- Consider adding haptic feedback on cancel (if device supports it)

### 5. 2D Mode Compatibility
- In 2D mode, use existing `screenToWorld` and `screenToFrame`
- Projection to plane is simpler (just z=0)
- Base vector calculation is 2D (no baseK)

### 6. Frame Inheritance
- When drawing in a parent frame, inherit baseJ and baseK
- Ensure baseJ is orthogonal to baseI
- Scale baseJ to match baseI magnitude for consistency

### 7. Visual Feedback Performance
- Update visual feedback on every mouse move (may be frequent)
- Use requestAnimationFrame for smooth updates
- Dispose of old geometry properly to avoid memory leaks

### 8. Cancel Drawing
- ESC key cancels drawing on desktop
- Cancel overlay button for touch screens
- Cancel should work at any point during drawing (origin selection or base vector definition)
- Clear all drawing state on cancel
- Exit drawing mode cleanly

---

## Testing Checklist

- [ ] Origin selection works in root space (2D and 3D)
- [ ] Origin selection works inside parent frames (2D and 3D)
- [ ] Base vector definition shows correct preview
- [ ] Frame creation with parent frame inheritance
- [ ] Frame creation in root space
- [ ] Touch screen support (single touch)
- [ ] Minimum vector length validation
- [ ] Edge case: vector parallel to parent's baseJ
- [ ] Visual feedback updates smoothly
- [ ] Drawing cancellation (ESC key for desktop, cancel overlay button for touch)
- [ ] Cancel overlay visibility and accessibility
- [ ] Cancel works during both origin selection and base vector definition
- [ ] 2D mode compatibility
- [ ] Coordinate system consistency (frame coordinates match visual)

---

## Implementation Steps

### Step 23.1: Update Drawing State Management
- Add `DrawingState` type and `DrawingStateData` interface
- Update `useCanvasDrawing` hook to manage two-step state
- Implement state transitions

### Step 23.2: Implement Plane Projection
- Create `projectToFramePlane` function
- Create `projectToGroundPlane` function
- Create `projectToPlane` wrapper function
- Test projection accuracy

### Step 23.3: Implement Base Vector Calculation
- Create `calculateBaseVectorsFromParent` function
- Create `calculateBaseVectorsFromRoot` function
- Handle edge cases (parallel vectors, small vectors)

### Step 23.4: Implement Visual Feedback
- Create `OriginMarker3D` component
- Create `BaseVectorPreview3D` component
- Optional: Create `FramePreviewGrid3D` component
- Integrate into `Canvas3D` rendering

### Step 23.5: Update Frame Creation Logic
- Create `createFrameFromDrawing` function
- Update frame creation to use new base vector calculation
- Ensure coordinate system consistency

### Step 23.6: Add Touch Support and Cancel Overlay
- Update touch event handlers in `Canvas3D`
- Ensure same two-step process works for touch
- Implement `DrawingCancelOverlay` component
- Integrate cancel overlay into `Canvas3D` or main app component
- Add ESC key handler for desktop cancel
- Test on touch devices
- Ensure cancel button is accessible and visible

### Step 23.7: Add Cancel Functionality
- Implement cancel handler in `useCanvasDrawing` hook
- Add ESC key handler in `Canvas3D` component
- Integrate `DrawingCancelOverlay` component
- Test cancel from both drawing states
- Ensure clean state cleanup on cancel

### Step 23.8: Testing and Refinement
- Test all edge cases
- Refine visual feedback
- Optimize performance
- Update documentation

---

## Migration Notes

### Breaking Changes
- Drawing behavior changes from rectangle to two-step process
- Users need to learn new interaction pattern
- May require UI hints/tutorial for first-time users

### Backward Compatibility
- Existing frames remain unchanged
- Only affects new frame creation
- No data migration needed

---

**Status**: 📋 **PLANNED** - Ready for implementation

**Estimated Complexity**: Medium-High
- Requires new state management
- New projection functions
- New visual feedback components
- Careful coordinate system handling

**Dependencies**: 
- Ray casting utilities (already exist in `src/utils/rayCasting3D.ts`)
- 3D rendering utilities (already exist in `src/utils/rendering3D.ts`)
- Frame selection utilities (already exist in `src/utils/frameSelection3D.ts`)
- 3D coordinate transformation utilities (already exist in `src/utils/frameTransforms.ts`)

**Note**: All required utilities already exist. If any functionality from Phase 22 is needed (such as 3D frame grid rendering or base vector handling), it will be implemented as part of this phase rather than being a dependency.

