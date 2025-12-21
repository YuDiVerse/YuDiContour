# Phase 24: Codebase Refactoring - File Size Optimization

**See [00-introduction.md](00-introduction.md) for overview and development workflow.**

**Note**: This phase focuses on refactoring large files (>500 lines) into smaller, focused modules. The refactoring should be "soft" - minimal changes to functionality, primarily splitting files while maintaining existing behavior.

---

## Overview

### Current Problem
Several files have grown beyond the 500-line limit and need to be split into smaller, focused modules:

**Files exceeding 500 lines (HARD LIMIT - MUST REFACTOR):**
1. `src/utils/pythonInjection.ts` (3063 lines) - **CRITICAL**: Python code injection logic (see [phase-25-python-injection-refactoring.md](phase-25-python-injection-refactoring.md))
2. `src/components/Canvas3D.tsx` (1215 lines) - Large 3D canvas component
3. `src/components/Canvas.tsx` (1005 lines) - Large 2D canvas component
4. `src/components/PropertiesPanel.tsx` (901 lines) - Properties panel component
5. `src/App.tsx` (874 lines) - Main application component with many responsibilities
6. `src/components/CodePanel.tsx` (741 lines) - Code editor panel component
7. `src/hooks/useCanvasDrawing.ts` (706 lines) - Drawing logic for both 2D and 3D
8. `src/utils/frameTransforms.ts` (590 lines) - Frame transformation utilities
9. `src/utils/formulaDrawing.ts` (514 lines) - Formula rendering utilities
10. `src/utils/codeGenerator.ts` (501 lines) - Code generation utilities

**Files exceeding 300 lines (SOFT LIMIT - CONSIDER REFACTORING):**
- `src/utils/marchingCubes.ts` (490 lines)
- `src/utils/pythonValidation.ts` (462 lines)
- `src/utils/parametricDrawing.ts` (450 lines)
- `src/utils/axesDrawing.ts` (440 lines)
- `src/hooks/useWorkspace.ts` (439 lines)
- `src/hooks/usePyScript.ts` (427 lines)
- `src/types/index.ts` (377 lines)
- `src/utils/functionDrawing.ts` (364 lines)
- `src/utils/rendering3D.ts` (352 lines)
- `src/components/MaximizedFrameView.tsx` (343 lines)
- `src/utils/surfaceDrawing3D.ts` (328 lines)
- `src/utils/frameDrawing.ts` (320 lines)
- `src/utils/implicitDrawing.ts` (304 lines)

### Refactoring Strategy
- **Soft refactoring**: Extract code into separate files without changing functionality
- **Target size**: ~300-500 lines per file (optimal: 200-400 lines)
- **Single responsibility**: Each file should have one clear purpose
- **Maintain existing behavior**: All tests should pass, no functionality changes

---

## Step 24.1: Analyze and Document File Sizes

**Task**: Identify all files exceeding size limits and document their structure.

**Implementation**:
- Run `scripts/check-file-sizes.ps1` to identify files exceeding size limits
- Document the structure and responsibilities of each large file
- Create a prioritized refactoring plan
- **Priority order**: Start with largest files first
  1. `pythonInjection.ts` (3063 lines) - **HIGHEST PRIORITY** (see [phase-25-python-injection-refactoring.md](phase-25-python-injection-refactoring.md))
  2. `Canvas3D.tsx` (1215 lines)
  3. `Canvas.tsx` (1005 lines)
  4. `PropertiesPanel.tsx` (901 lines)
  5. `App.tsx` (874 lines)
  6. `CodePanel.tsx` (741 lines)
  7. `useCanvasDrawing.ts` (706 lines)
  8. `frameTransforms.ts` (590 lines)
  9. `formulaDrawing.ts` (514 lines)
  10. `codeGenerator.ts` (501 lines)

**Tests**:
- Verify file size analysis is accurate
- Verify refactoring plan covers all large files
- Verify dependencies are correctly identified

**Commit**: `refactor: analyze file sizes and create refactoring plan`

---

## Step 24.2: Note on pythonInjection.ts Refactoring

**Task**: `pythonInjection.ts` (3063 lines) is too large to refactor in a single step.

**Implementation**:
- **See [phase-25-python-injection-refactoring.md](phase-25-python-injection-refactoring.md)** for the complete refactoring plan
- Phase 25 breaks down the pythonInjection refactoring into 14 manageable steps
- This refactoring should be completed before or in parallel with other phase 24 steps
- Priority: High (largest file in the codebase)

**Note**: The pythonInjection refactoring is now a separate phase due to its complexity and size.

---

## Step 24.3: Refactor PropertiesPanel.tsx - Extract Sub-Components

**Task**: Split `src/components/PropertiesPanel.tsx` (901 lines) into smaller sub-components.

**Implementation**:
- Analyze the structure to identify logical sections
- Extract frame properties editing to `src/components/FramePropertiesEditor.tsx`
- Extract vector management to `src/components/VectorManager.tsx`
- Extract function management to `src/components/FunctionManager.tsx`
- Extract plot management to `src/components/PlotManager.tsx`
- Extract formula management to `src/components/FormulaManager.tsx`
- Keep only coordination logic in `PropertiesPanel.tsx`
- Each component should be <300 lines
- Target: Reduce `PropertiesPanel.tsx` to <300 lines

**Tests**:
- Verify all existing tests still pass
- Add tests for extracted components
- Verify all property editing works correctly
- Verify all management operations work correctly

**Commit**: `refactor: split PropertiesPanel.tsx into focused sub-components`

---

## Step 24.4: Refactor CodePanel.tsx - Extract Sub-Components

**Task**: Split `src/components/CodePanel.tsx` (741 lines) into smaller sub-components.

**Implementation**:
- Analyze the structure to identify logical sections
- Extract code editor to `src/components/CodeEditor.tsx`
- Extract execution controls to `src/components/ExecutionControls.tsx`
- Extract result display to `src/components/ExecutionResult.tsx`
- Extract code generation helpers to `src/utils/codePanelHelpers.ts`
- Keep only coordination logic in `CodePanel.tsx`
- Each component should be <300 lines
- Target: Reduce `CodePanel.tsx` to <300 lines

**Tests**:
- Verify all existing tests still pass
- Add tests for extracted components
- Verify code editing works correctly
- Verify code execution works correctly

**Commit**: `refactor: split CodePanel.tsx into focused sub-components`

---

## Step 24.5: Refactor frameTransforms.ts - Extract Transformation Utilities

**Task**: Split `src/utils/frameTransforms.ts` (590 lines) into smaller, focused modules.

**Implementation**:
- Extract 2D transformation functions to `src/utils/frameTransforms2D.ts`
- Extract 3D transformation functions to `src/utils/frameTransforms3D.ts`
- Extract coordinate conversion utilities to `src/utils/coordinateTransforms.ts`
- Extract common transformation logic to `src/utils/transformHelpers.ts`
- Keep only high-level coordination in `frameTransforms.ts`
- Each module should be <300 lines
- Target: Reduce `frameTransforms.ts` to <200 lines

**Tests**:
- Verify all existing tests still pass
- Add tests for extracted modules
- Verify all transformations work correctly
- Verify coordinate conversions are accurate

**Commit**: `refactor: split frameTransforms.ts into focused modules`

---

## Step 24.7: Refactor App.tsx - Extract Modal Management

**Task**: Extract modal state and handlers from `src/App.tsx` into a custom hook.

**Implementation**:
- Create `src/hooks/useModalState.ts` hook
- Extract modal state management logic
- Extract modal handlers (open, close, confirm, cancel)
- Update `App.tsx` to use the new hook
- Keep only high-level coordination in `App.tsx`
- Target: Reduce `App.tsx` by ~50-100 lines

**Tests**:
- Verify all existing tests still pass
- Add tests for `useModalState` hook
- Verify modal functionality is unchanged

**Commit**: `refactor: extract modal management from App.tsx to useModalState hook`

---

## Step 24.8: Refactor App.tsx - Extract Auto-Execution Logic

**Task**: Extract auto-execution logic from `src/App.tsx` into a custom hook.

**Implementation**:
- Create `src/hooks/useAutoExecution.ts` hook
- Extract auto-execution state and logic
- Extract viewport caching logic
- Extract execution result handling
- Extract callback handlers for vectors, functions, plots, etc.
- Update `App.tsx` to use the new hook
- Target: Reduce `App.tsx` by ~200-300 lines

**Tests**:
- Verify all existing tests still pass
- Add tests for `useAutoExecution` hook
- Verify auto-execution behavior is unchanged
- Verify viewport caching works correctly

**Commit**: `refactor: extract auto-execution logic from App.tsx to useAutoExecution hook`

---

## Step 24.9: Refactor App.tsx - Extract Keyboard Handlers

**Task**: Extract keyboard and zoom handlers from `src/App.tsx` into a custom hook.

**Implementation**:
- Create `src/hooks/useKeyboardAndZoom.ts` hook
- Extract keyboard event handlers (Delete, Backspace, zoom prevention)
- Extract zoom handlers (zoom in, zoom out, zoom reset)
- Extract browser zoom prevention logic
- Update `App.tsx` to use the new hook
- Target: Reduce `App.tsx` by ~100-150 lines

**Tests**:
- Verify all existing tests still pass
- Add tests for `useKeyboardAndZoom` hook
- Verify keyboard shortcuts work correctly
- Verify zoom prevention works correctly

**Commit**: `refactor: extract keyboard and zoom handlers from App.tsx to useKeyboardAndZoom hook`

---

## Step 24.10: Refactor App.tsx - Extract Frame Update Handlers

**Task**: Extract frame update handlers from `src/App.tsx` into utility functions or a hook.

**Implementation**:
- Create `src/hooks/useFrameUpdates.ts` hook or `src/utils/frameUpdateHandlers.ts`
- Extract all frame update handlers (vectors, functions, plots, etc.)
- Extract debounced code generation logic
- Extract frame update coordination logic
- Update `App.tsx` to use the new hook/utilities
- Target: Reduce `App.tsx` by ~150-200 lines

**Tests**:
- Verify all existing tests still pass
- Add tests for frame update handlers
- Verify debounced code generation works correctly
- Verify all frame update operations work correctly

**Commit**: `refactor: extract frame update handlers from App.tsx`

---

## Step 24.11: Refactor Canvas3D.tsx - Extract Event Handlers

**Task**: Extract event handlers from `src/components/Canvas3D.tsx` into a custom hook.

**Implementation**:
- Create `src/hooks/useCanvas3DEvents.ts` hook
- Extract mouse event handlers (mousedown, mousemove, mouseup)
- Extract touch event handlers
- Extract wheel event handlers
- Extract keyboard event handlers
- Update `Canvas3D.tsx` to use the new hook
- Target: Reduce `Canvas3D.tsx` by ~300-400 lines

**Tests**:
- Verify all existing tests still pass
- Add tests for `useCanvas3DEvents` hook
- Verify all event handlers work correctly
- Verify drawing, selection, and camera controls work

**Commit**: `refactor: extract event handlers from Canvas3D.tsx to useCanvas3DEvents hook`

---

## Step 24.12: Refactor Canvas3D.tsx - Extract Rendering Logic

**Task**: Extract rendering logic from `src/components/Canvas3D.tsx` into a custom hook.

**Implementation**:
- Create `src/hooks/useCanvas3DRendering.ts` hook
- Extract Three.js initialization logic
- Extract scene, camera, renderer setup
- Extract frame rendering coordination
- Extract animation loop logic
- Update `Canvas3D.tsx` to use the new hook
- Target: Reduce `Canvas3D.tsx` by ~200-300 lines

**Tests**:
- Verify all existing tests still pass
- Add tests for `useCanvas3DRendering` hook
- Verify rendering works correctly
- Verify all 3D elements render properly

**Commit**: `refactor: extract rendering logic from Canvas3D.tsx to useCanvas3DRendering hook`

---

## Step 24.13: Refactor Canvas3D.tsx - Extract Drawing Feedback

**Task**: Extract drawing visual feedback from `src/components/Canvas3D.tsx` into a separate component or hook.

**Implementation**:
- Create `src/components/DrawingFeedback3D.tsx` component or `src/hooks/useDrawingFeedback3D.ts` hook
- Extract drawing state visualization logic
- Extract origin marker rendering
- Extract base vector preview rendering
- Update `Canvas3D.tsx` to use the new component/hook
- Target: Reduce `Canvas3D.tsx` by ~100-150 lines

**Tests**:
- Verify all existing tests still pass
- Add tests for drawing feedback component/hook
- Verify visual feedback works correctly during drawing

**Commit**: `refactor: extract drawing feedback from Canvas3D.tsx`

---

## Step 24.14: Refactor Canvas.tsx - Extract Panning Logic

**Task**: Extract panning logic from `src/components/Canvas.tsx` into a custom hook.

**Implementation**:
- Create `src/hooks/useCanvasPanning.ts` hook
- Extract panning state management
- Extract panning event handlers
- Extract frame panning logic
- Update `Canvas.tsx` to use the new hook
- Target: Reduce `Canvas.tsx` by ~150-200 lines

**Tests**:
- Verify all existing tests still pass
- Add tests for `useCanvasPanning` hook
- Verify panning works correctly
- Verify frame panning works correctly

**Commit**: `refactor: extract panning logic from Canvas.tsx to useCanvasPanning hook`

---

## Step 24.15: Refactor Canvas.tsx - Extract Rendering Logic

**Task**: Extract rendering logic from `src/components/Canvas.tsx` into a custom hook.

**Implementation**:
- Create `src/hooks/useCanvasRendering.ts` hook
- Extract canvas drawing logic
- Extract frame rendering coordination
- Extract 3D viewport frame rendering
- Update `Canvas.tsx` to use the new hook
- Target: Reduce `Canvas.tsx` by ~200-300 lines

**Tests**:
- Verify all existing tests still pass
- Add tests for `useCanvasRendering` hook
- Verify rendering works correctly
- Verify all 2D elements render properly

**Commit**: `refactor: extract rendering logic from Canvas.tsx to useCanvasRendering hook`

---

## Step 24.16: Refactor useCanvasDrawing.ts - Split 2D and 3D Drawing Logic

**Task**: Split `src/hooks/useCanvasDrawing.ts` into separate hooks for 2D and 3D drawing.

**Implementation**:
- Create `src/hooks/useCanvasDrawing2D.ts` for 2D rectangle drawing
- Create `src/hooks/useCanvasDrawing3D.ts` for 3D two-step drawing
- Create `src/hooks/useCanvasDrawing.ts` as a coordinator that selects the appropriate hook
- Extract common utilities to `src/utils/drawingUtils.ts` if needed
- Update all components using `useCanvasDrawing` to work with the new structure
- Target: Each hook should be ~300-400 lines

**Tests**:
- Verify all existing tests still pass
- Add tests for `useCanvasDrawing2D` hook
- Add tests for `useCanvasDrawing3D` hook
- Verify 2D drawing works correctly
- Verify 3D drawing works correctly
- Verify mode switching works correctly

**Commit**: `refactor: split useCanvasDrawing into separate 2D and 3D hooks`

---

## Step 24.17: Review and Optimize Large Utility Files

**Task**: Review and refactor utility files that are close to or exceed limits.

**Implementation**:
- Review `src/utils/formulaDrawing.ts` (514 lines) - extract formula rendering logic
- Review `src/utils/codeGenerator.ts` (501 lines) - extract code generation templates
- Review `src/utils/marchingCubes.ts` (490 lines) - extract marching cubes algorithm sections
- Review `src/utils/pythonValidation.ts` (462 lines) - extract validation rules
- Review `src/utils/parametricDrawing.ts` (450 lines) - extract parametric curve logic
- Review `src/utils/axesDrawing.ts` (440 lines) - extract axes rendering logic
- Extract large sections into focused modules
- Each module should be <300 lines

**Tests**:
- Verify all existing tests still pass
- Verify all utility functions work correctly
- Verify no functionality is lost

**Commit**: `refactor: optimize large utility files`

---

## Step 24.18: Review and Optimize useWorkspace.ts

**Task**: Review `src/hooks/useWorkspace.ts` and extract any large sections if needed.

**Implementation**:
- Review `useWorkspace.ts` structure
- If any section exceeds 200 lines, consider extracting it
- Extract localStorage persistence logic if it's large
- Extract frame management logic if it's large
- Ensure the hook remains cohesive and focused
- Target: Keep file under 500 lines, ideally under 400 lines

**Tests**:
- Verify all existing tests still pass
- Verify workspace functionality is unchanged
- Verify persistence works correctly

**Commit**: `refactor: optimize useWorkspace.ts structure if needed`

---

## Step 24.19: Final Verification and Cleanup

**Task**: Verify all refactoring is complete and clean up any issues.

**Implementation**:
- Run all tests to ensure nothing is broken
- Verify all files are under 500 lines
- Check for any circular dependencies
- Verify imports are clean and organized
- Remove any unused code
- Update documentation if needed
- Run linter and fix any issues

**Tests**:
- All existing tests pass
- No new test failures
- Code compiles without errors
- No linter errors

**Commit**: `refactor: final verification and cleanup of refactored codebase`

---

## Refactoring Guidelines

### General Principles
- **Soft refactoring**: Extract code without changing functionality
- **Single responsibility**: Each file should have one clear purpose
- **Maintain tests**: All existing tests should continue to pass
- **Incremental**: Complete one step at a time, verify before moving on

### File Size Targets
- **Ideal**: 200-400 lines per file
- **Maximum**: 500 lines per file (hard limit)
- **Soft limit**: 300 lines (consider refactoring if exceeded)

### Extraction Patterns
- **State management**: Extract to custom hooks (`src/hooks/`)
- **Event handlers**: Extract to custom hooks (`src/hooks/`)
- **Rendering logic**: Extract to custom hooks or utility functions
- **UI components**: Extract to separate components (`src/components/`)
- **Utilities**: Extract to utility files (`src/utils/`)

### Testing Strategy
- Run tests after each step
- Add tests for new hooks/components
- Verify no functionality is lost
- Verify performance is maintained

---

## Dependencies

**No external dependencies** - This is a pure refactoring phase that only reorganizes existing code.

---

## Migration Notes

### Breaking Changes
- **None expected** - This is a soft refactoring that maintains all existing functionality
- Internal structure changes only, no API changes

### Backward Compatibility
- All existing functionality should work exactly as before
- No data migration needed
- No user-facing changes

---

**Status**: 📋 **PLANNED** - Ready for implementation

**Estimated Complexity**: Medium-High
- Requires careful extraction to maintain functionality
- **19 files need refactoring** (10 exceeding 500 lines, 9 exceeding 300 lines)
- `pythonInjection.ts` is particularly large (3063 lines) and has its own phase (see [phase-25-python-injection-refactoring.md](phase-25-python-injection-refactoring.md))
- Need to ensure no circular dependencies
- Need to maintain test coverage
- Multiple components and utilities need splitting

**Priority**: High
- Files exceed size limits
- Code maintainability is important
- Easier to work with smaller files

