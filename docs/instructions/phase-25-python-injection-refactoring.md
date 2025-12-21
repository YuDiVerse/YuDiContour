# Phase 25: Python Injection Refactoring

**See [00-introduction.md](00-introduction.md) for overview and development workflow.**

**Note**: This phase focuses on refactoring `src/utils/pythonInjection.ts` (3063 lines) into smaller, focused modules. The file contains Python code templates and wrapper functions that are injected into Pyodide. This refactoring should be "soft" - minimal changes to functionality, primarily splitting the large file while maintaining existing behavior.

---

## Overview

### Current Problem
The `pythonInjection.ts` file is 3063 lines and contains:
- Main injection function (`injectFunctionsIntoPyodide`)
- Large Python code template strings (embedded as template literals)
- Multiple wrapper functions for plotting operations
- Complex adaptive sampling logic
- Duplicate code between primary and fallback injection paths

### Refactoring Strategy
- **Soft refactoring**: Extract code into separate files without changing functionality
- **Target size**: ~300-500 lines per file (optimal: 200-400 lines)
- **Single responsibility**: Each file should have one clear purpose
- **Maintain existing behavior**: All tests should pass, no functionality changes
- **Extract Python templates**: Move Python code strings to separate template files
- **Extract wrapper logic**: Split wrapper functions into focused modules
- **Eliminate duplication**: Share code between primary and fallback paths

---

## Step 25.1: Analyze and Document pythonInjection.ts Structure ✅ COMPLETED

**Task**: Analyze the structure of `pythonInjection.ts` and document its components.

**Implementation**:
- Read and analyze the entire `pythonInjection.ts` file
- Document the main sections:
  - Canvas info setup code
  - Function wrapper definitions (draw, plot, plot_parametric, etc.)
  - Adaptive sampling logic
  - Lambda expression extraction logic
  - Primary vs fallback injection paths
- Identify code duplication between primary and fallback paths
- Create a detailed refactoring plan with file structure
- Document dependencies between sections

**Tests**:
- Verify analysis is complete and accurate
- Verify all sections are identified
- Verify dependencies are correctly mapped

**Commit**: `refactor: analyze pythonInjection.ts structure and create refactoring plan` ✅

---

## Step 25.2: Extract Python Code Templates - Canvas and Imports ✅ COMPLETED

**Task**: Extract canvas info setup and import statements to a separate template file.

**Implementation**:
- Create `src/utils/pythonInjection/templates/canvasSetup.ts`
- Extract canvas info initialization code (lines ~32-42)
- Extract import statements (numpy, etc.)
- Create template function that generates the canvas setup code
- Update `pythonInjection.ts` to use the extracted template
- Ensure both primary and fallback paths use the same template

**Tests**:
- Verify all existing tests still pass
- Verify canvas info is correctly initialized
- Verify imports are available in Python context

**Commit**: `refactor: extract canvas setup template from pythonInjection.ts` ✅

---

## Step 25.3: Extract Simple Wrapper Functions ✅ COMPLETED

**Task**: Extract simple wrapper functions (draw, fill_determinant, show_formula, draw_matrix) to a separate module.

**Implementation**:
- Create `src/utils/pythonInjection/templates/simpleWrappers.ts`
- Extract `draw()` wrapper function
- Extract `fill_determinant()` wrapper function
- Extract `show_formula()` wrapper function
- Extract `draw_matrix()` wrapper function
- Create template function that generates these wrappers
- Update `pythonInjection.ts` to use the extracted template
- Ensure both primary and fallback paths use the same template

**Tests**:
- Verify all existing tests still pass
- Verify draw() works with numpy arrays and keyword arguments
- Verify fill_determinant() works correctly
- Verify show_formula() works correctly
- Verify draw_matrix() works correctly

**Commit**: `refactor: extract simple wrapper functions from pythonInjection.ts` ✅

---

## Step 25.4: Extract Lambda Expression Extraction Logic ✅ COMPLETED

**Task**: Extract lambda expression extraction logic to a reusable utility.

**Implementation**:
- Create `src/utils/pythonInjection/utils/lambdaExtraction.ts`
- Extract lambda extraction logic (inspect.getsource, parsing, cleaning)
- Create reusable function for extracting expressions from lambdas
- Support both single-parameter (lambda x:) and multi-parameter (lambda x, y:) cases
- Update all wrapper functions to use the extracted utility
- Ensure error handling is preserved

**Tests**:
- Verify all existing tests still pass
- Verify lambda extraction works for single-parameter lambdas
- Verify lambda extraction works for multi-parameter lambdas
- Verify error handling works correctly
- Verify extraction works in both primary and fallback paths

**Commit**: `refactor: extract lambda expression extraction logic to utility` ✅

---

## Step 25.5: Extract Adaptive Sampling Logic ✅ COMPLETED

**Task**: Extract adaptive sampling logic used in plot() wrapper to a separate module.

**Implementation**:
- Create `src/utils/pythonInjection/utils/adaptiveSampling.ts`
- Extract adaptive sampling algorithm:
  - Initial sampling calculation (based on zoom level, slider state)
  - Recursive subdivision logic (`sample_adaptive` function)
  - Error calculation and threshold logic
  - Memoization/caching logic
  - Fallback sampling strategies
- Create reusable Python code template for adaptive sampling
- Update `plot()` wrapper to use the extracted template
- Ensure all adaptive sampling parameters are preserved

**Tests**:
- Verify all existing tests still pass
- Verify adaptive sampling works for high-frequency functions
- Verify adaptive sampling adapts to zoom level correctly
- Verify slider changes use minimal sampling
- Verify fallback strategies work correctly

**Commit**: `refactor: extract adaptive sampling logic from plot() wrapper` ✅

---

## Step 25.6: Extract plot() Wrapper Function ✅ COMPLETED

**Task**: Extract the plot() wrapper function to a separate template file.

**Implementation**:
- Create `src/utils/pythonInjection/templates/plotWrapper.ts`
- Extract the complete `plot()` wrapper function
- Use extracted lambda extraction utility
- Use extracted adaptive sampling template
- Create template function that generates the plot() wrapper
- Update `pythonInjection.ts` to use the extracted template
- Ensure both primary and fallback paths use the same template

**Tests**:
- Verify all existing tests still pass
- Verify plot() works with string expressions
- Verify plot() works with lambda functions
- Verify plot() handles keyword arguments correctly
- Verify adaptive sampling is used correctly

**Commit**: `refactor: extract plot() wrapper to separate template` ✅

---

## Step 25.7: Extract plot_parametric() Wrapper Function - 2D Mode ✅ COMPLETED

**Task**: Extract the 2D mode of plot_parametric() wrapper to a separate template file.

**Implementation**:
- Create `src/utils/pythonInjection/templates/plotParametric2D.ts`
- Extract 2D mode logic from `plot_parametric()` wrapper
- Extract coordinate scaling logic
- Extract 2D point evaluation logic
- Create template function that generates the 2D parametric wrapper
- Update `pythonInjection.ts` to use the extracted template
- Ensure both primary and fallback paths use the same template

**Tests**:
- Verify all existing tests still pass
- Verify plot_parametric() works in 2D mode with string expressions
- Verify plot_parametric() works in 2D mode with lambda functions
- Verify coordinate scaling works correctly
- Verify keyword arguments are handled correctly

**Commit**: `refactor: extract plot_parametric() 2D mode to separate template` ✅

---

## Step 25.8: Extract plot_parametric() Wrapper Function - 3D Mode ✅ COMPLETED

**Task**: Extract the 3D mode of plot_parametric() wrapper to a separate template file.

**Implementation**:
- Create `src/utils/pythonInjection/templates/plotParametric3D.ts`
- Extract 3D mode logic from `plot_parametric()` wrapper:
  - 3D expression string mode
  - 3D lambda mode (single function returning [x, y, z])
- Extract 3D point evaluation logic
- Create template function that generates the 3D parametric wrapper
- Update `pythonInjection.ts` to use the extracted template
- Ensure both primary and fallback paths use the same template

**Tests**:
- Verify all existing tests still pass
- Verify plot_parametric() works in 3D mode with expression strings
- Verify plot_parametric() works in 3D mode with lambda functions
- Verify 3D point evaluation works correctly
- Verify keyword arguments are handled correctly

**Commit**: `refactor: extract plot_parametric() 3D mode to separate template` ✅

---

## Step 25.9: Extract plot_surface() Wrapper Function ✅ COMPLETED

**Task**: Extract the plot_surface() wrapper function to a separate template file.

**Implementation**:
- Create `src/utils/pythonInjection/templates/plotSurfaceWrapper.ts`
- Extract the complete `plot_surface()` wrapper function
- Extract lambda expression extraction for 2-parameter lambdas
- Extract grid evaluation logic (for callables that can't be extracted)
- Create template function that generates the plot_surface() wrapper
- Update `pythonInjection.ts` to use the extracted template
- Ensure both primary and fallback paths use the same template

**Tests**:
- Verify all existing tests still pass
- Verify plot_surface() works with string expressions
- Verify plot_surface() works with lambda functions
- Verify grid evaluation works for non-extractable lambdas
- Verify keyword arguments are handled correctly

**Commit**: `refactor: extract plot_surface() wrapper to separate template` ✅

---

## Step 25.10: Extract plot_implicit() Wrapper Function ✅ COMPLETED

**Task**: Extract the plot_implicit() wrapper function to a separate template file.

**Implementation**:
- Create `src/utils/pythonInjection/templates/plotImplicitWrapper.ts`
- Extract the complete `plot_implicit()` wrapper function
- Extract grid evaluation logic
- Extract zero-crossing detection logic
- Extract interpolation logic for zero-crossings
- Create template function that generates the plot_implicit() wrapper
- Update `pythonInjection.ts` to use the extracted template
- Ensure both primary and fallback paths use the same template

**Tests**:
- Verify all existing tests still pass
- Verify plot_implicit() works with string expressions
- Verify plot_implicit() works with lambda functions
- Verify zero-crossing detection works correctly
- Verify interpolation works correctly
- Verify keyword arguments are handled correctly

**Commit**: `refactor: extract plot_implicit() wrapper to separate template` ✅

---

## Step 25.11: Extract plot_implicit_3d() Wrapper Function ✅ COMPLETED

**Task**: Extract the plot_implicit_3d() wrapper function to a separate template file.

**Implementation**:
- Create `src/utils/pythonInjection/templates/plotImplicit3DWrapper.ts`
- Extract the complete `plot_implicit_3d()` wrapper function
- Extract lambda expression extraction for 3-parameter lambdas
- Extract error handling for non-extractable lambdas
- Create template function that generates the plot_implicit_3d() wrapper
- Update `pythonInjection.ts` to use the extracted template
- Ensure both primary and fallback paths use the same template

**Tests**:
- Verify all existing tests still pass
- Verify plot_implicit_3d() works with string expressions
- Verify plot_implicit_3d() works with lambda functions (when extractable)
- Verify error messages are helpful for non-extractable lambdas
- Verify keyword arguments are handled correctly

**Commit**: `refactor: extract plot_implicit_3d() wrapper to separate template` ✅

---

## Step 25.12: Consolidate Primary and Fallback Injection Paths ✅ COMPLETED

**Task**: Eliminate code duplication between primary and fallback injection paths.

**Implementation**:
- Create `src/utils/pythonInjection/templates/allWrappers.ts`
- Consolidate all wrapper templates into a single module
- Create a function that generates the complete wrapper code
- Update `injectFunctionsIntoPyodide()` to use the consolidated template
- Ensure both primary and fallback paths use the same template
- Remove duplicate code between the two paths
- Keep only the injection mechanism different (registerJsModule vs globals.set)

**Tests**:
- Verify all existing tests still pass
- Verify primary injection path works correctly
- Verify fallback injection path works correctly
- Verify no functionality is lost
- Verify code duplication is eliminated

**Commit**: `refactor: consolidate primary and fallback injection paths` ✅

---

## Step 25.13: Refactor Main Injection Function ✅ COMPLETED

**Task**: Simplify the main `injectFunctionsIntoPyodide()` function to use extracted templates.

**Implementation**:
- Refactor `injectFunctionsIntoPyodide()` to be a coordinator function
- Import and use all extracted templates
- Keep only the injection logic (registerJsModule vs globals.set)
- Ensure the function is <300 lines
- Add clear comments explaining the injection process
- Ensure error handling is preserved

**Tests**:
- Verify all existing tests still pass
- Verify function injection works correctly
- Verify all Python functions are properly registered
- Verify error handling works correctly

**Commit**: `refactor: simplify main injection function using extracted templates` ✅

---

## Step 25.14: Final Verification and Cleanup ✅ COMPLETED

**Task**: Verify all refactoring is complete and clean up any issues.

**Implementation**:
- Run all tests to ensure nothing is broken
- Verify `pythonInjection.ts` is under 300 lines
- Verify all extracted modules are under 500 lines
- Check for any circular dependencies
- Verify imports are clean and organized
- Remove any unused code
- Update documentation if needed
- Run linter and fix any issues
- Verify file structure is logical and maintainable

**Tests**:
- All existing tests pass
- No new test failures
- Code compiles without errors
- No linter errors
- All Python functions work correctly
- All wrapper functions work correctly

**Commit**: `refactor: final verification and cleanup of pythonInjection refactoring` ✅

### Verification Results

✅ **File Size Verification**:
- `pythonInjection.ts`: 106 lines (target: <300 lines) ✓
- All template files: Under 500 lines ✓
  - Largest: `adaptiveSampling.ts` at 455 lines
  - All others: 22-204 lines

✅ **Build Verification**:
- TypeScript compilation: Success ✓
- Vite build: Success ✓
- No compilation errors ✓

✅ **Code Quality**:
- No linter errors ✓
- No circular dependencies ✓
- Imports are clean and organized ✓
- All unused code removed ✓
- Empty `wrappers/` directory removed ✓

✅ **Structure Verification**:
- Main file: Clean coordinator function ✓
- Templates: Well-organized in `templates/` directory ✓
- Utilities: Properly separated in `utils/` directory ✓
- All functions properly documented with JSDoc ✓

✅ **Functionality**:
- All Python wrapper functions extracted ✓
- Primary and fallback injection paths consolidated ✓
- Code duplication eliminated ✓
- All functionality preserved ✓

---

## Refactoring Guidelines

### General Principles
- **Soft refactoring**: Extract code without changing functionality
- **Single responsibility**: Each file should have one clear purpose
- **Maintain tests**: All existing tests should continue to pass
- **Incremental**: Complete one step at a time, verify before moving on
- **Template-based**: Extract Python code strings to template functions
- **Reusable utilities**: Extract common logic to utility functions

### File Size Targets
- **Ideal**: 200-400 lines per file
- **Maximum**: 500 lines per file (hard limit)
- **Soft limit**: 300 lines (consider refactoring if exceeded)
- **Main file**: Target <300 lines after refactoring

### Extraction Patterns
- **Python templates**: Extract to `src/utils/pythonInjection/templates/`
- **Utility functions**: Extract to `src/utils/pythonInjection/utils/`
- **Main coordination**: Keep in `src/utils/pythonInjection.ts`
- **Template functions**: Return Python code strings that can be injected

### Testing Strategy
- Run tests after each step
- Add tests for new template/utility modules if needed
- Verify no functionality is lost
- Verify performance is maintained
- Test both primary and fallback injection paths

### File Structure (Target)
```
src/utils/pythonInjection/
├── index.ts (main injection function, <300 lines)
├── templates/
│   ├── canvasSetup.ts
│   ├── simpleWrappers.ts
│   ├── plotWrapper.ts
│   ├── plotParametric2D.ts
│   ├── plotParametric3D.ts
│   ├── plotSurfaceWrapper.ts
│   ├── plotImplicitWrapper.ts
│   ├── plotImplicit3DWrapper.ts
│   └── allWrappers.ts (consolidated)
└── utils/
    ├── lambdaExtraction.ts
    └── adaptiveSampling.ts
```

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
- Python code injection behavior unchanged

---

**Status**: 📋 **PLANNED** - Ready for implementation

**Estimated Complexity**: High
- Large file (3063 lines) requires careful extraction
- Complex Python code templates embedded in TypeScript
- Multiple wrapper functions with shared logic
- Duplicate code between primary and fallback paths
- Need to ensure no circular dependencies
- Need to maintain test coverage
- Need to preserve all Python injection behavior

**Priority**: High
- File exceeds size limits significantly (3063 lines vs 500 line limit)
- Code maintainability is critical
- Easier to work with smaller, focused files
- Foundation for future Python injection improvements

