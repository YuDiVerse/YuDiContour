# Phase 21: 2D/3D Mode Switching and UI Integration

**See [00-introduction.md](00-introduction.md) for overview and development workflow.**

**Note**: This phase implements the UI for switching between 2D and 3D modes, ensures backward compatibility, and polishes the integration of both modes into a cohesive experience.

**Important**: This phase replaces the temporary 3D mode access method added in Phase 17 (Step 17.3a) with a proper UI toggle. Remove the temporary access code once the UI toggle is implemented.

---

### [ ] Step 21.1: Add Mode Toggle UI Component
**Task**: Create UI control for switching between 2D and 3D modes.

**Implementation**:
- Create `src/components/ModeToggle.tsx`:
  - Toggle button or dropdown: "2D" / "3D"
  - Visual indicator of current mode
  - Keyboard shortcut (e.g., M key) for quick switching
  - Tooltip explaining mode differences
- Add mode toggle to toolbar
- Update workspace state on mode change
- Persist mode preference in workspace
- Show/hide mode-specific UI elements based on current mode

**Tests**:
- Test mode toggle button
- Test keyboard shortcut
- Test mode persistence
- Test UI visibility changes
- Test mode state updates

**Commit**: `feat: add mode toggle UI component for 2D/3D switching`

---

### [ ] Step 21.2: Implement Mode Switching Logic
**Task**: Handle seamless switching between 2D and 3D modes.

**Implementation**:
- Create `src/utils/modeSwitching.ts`:
  - `switchTo2D(workspace, viewport, camera)` - Switch to 2D mode
  - `switchTo3D(workspace, viewport, camera)` - Switch to 3D mode
  - Convert viewport state between modes (from Phase 19)
  - Preserve frame states where possible
  - Handle mode-specific data (2D frames vs 3D frames)
- Update workspace on mode switch:
  - Update default mode
  - Convert frames if needed (2D frames work in 3D, 3D frames need handling in 2D)
  - Preserve user data (vectors, functions, etc.)
- Show loading state during mode switch (if needed)
- Handle errors gracefully (e.g., 3D frames in 2D mode)

**Tests**:
- Test switching from 2D to 3D
- Test switching from 3D to 2D
- Test viewport preservation
- Test frame state preservation
- Test error handling
- Test mode switch performance

**Commit**: `feat: implement mode switching logic with state preservation`

---

### [ ] Step 21.3: Update UI Components for Mode Awareness
**Task**: Make UI components aware of current mode and adapt accordingly.

**Implementation**:
- Update frame properties panel:
  - Show 2D fields (baseI, baseJ) in 2D mode
  - Show 3D fields (baseI, baseJ, baseK) in 3D mode
  - Show origin2D in 2D mode, origin3D in 3D mode
  - Validate inputs based on mode
- Update code panel:
  - Show mode-specific function examples
  - Highlight mode-specific functions
  - Show warnings for incompatible functions
- Update toolbar:
  - Show/hide mode-specific tools
  - Adapt tooltips for current mode
- Update canvas:
  - Render appropriate canvas (2D or 3D) based on mode
  - Handle mode-specific interactions

**Tests**:
- Test frame properties panel in both modes
- Test code panel adaptation
- Test toolbar visibility
- Test canvas rendering
- Test UI consistency

**Commit**: `feat: update UI components for mode awareness`

---

### [ ] Step 21.4: Ensure Backward Compatibility
**Task**: Ensure all existing 2D functionality works correctly and 2D workspaces load properly.

**Implementation**:
- Test all existing 2D features:
  - 2D frames work correctly
  - 2D vectors render properly
  - 2D functions plot correctly
  - 2D parametric curves work
  - 2D implicit plots work
  - LaTeX formulas work
  - Matrix visualization works
- Workspace compatibility:
  - Old 2D workspaces load correctly
  - 2D workspaces can be opened in 3D mode (2D frames displayed in 3D space)
  - Migration path for old workspaces
- Function compatibility:
  - 2D Python functions work in 2D mode
  - 2D functions can be used in 3D mode (projected to z=0 plane)
  - Clear error messages for incompatible operations
- Performance:
  - 2D mode performance unchanged
  - 3D mode performs well
  - No regressions in 2D rendering

**Tests**:
- Test all 2D features still work
- Test old workspace loading
- Test 2D functions in 3D mode
- Test error messages
- Test performance in both modes
- Test no regressions

**Commit**: `feat: ensure backward compatibility with existing 2D functionality`

---

### [ ] Step 21.5: Add 3D Mode Documentation and Examples
**Task**: Document 3D mode features and provide examples.

**Implementation**:
- Update code templates with 3D examples:
  - 3D vector examples: `draw(np.array([1, 2, 3]))`
  - 3D surface examples: `plot_surface(lambda x, y: x**2 + y**2, -5, 5, -5, 5)`
  - 3D parametric curve examples: `plot_parametric(lambda t: [np.cos(t), np.sin(t), t], 0, 2*np.pi)`
  - 3D implicit surface examples: `plot_implicit_3d(lambda x, y, z: x**2 + y**2 + z**2 - 1, -2, 2, -2, 2, -2, 2)`
- Update README with 3D mode information
- Add 3D mode tutorial or guide
- Document camera controls
- Document mode switching
- Add example workspaces demonstrating 3D features

**Tests**:
- Test 3D examples render correctly
- Test code generation includes 3D examples
- Test documentation accuracy
- Verify examples are mathematically correct

**Commit**: `docs: add 3D mode documentation and examples`

---

**Status**: ⏳ **NOT STARTED** - Mode toggle and UI polish

