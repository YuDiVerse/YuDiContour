# Phase 4: Python runtime

**Goal:** Python runs in isolation, can be stopped, starts clean each time and is fast. All text formulas are evaluated there.

**Depends on:** 3. **Skills:** python-runtime, security, math, calculus.
**Fixes from the review:** S1, S2, S5, M1, M4, M5, M6, M8, P1 to P8, U5.

## Verify first

- The current Pyodide version and its changes since 0.25.1. On 23 December 2026 it was 314.0.8 with Python 3.14. Workers must be modules, and `toJs` returns plain objects for dictionaries.
- That a worker starts inside an iframe on another origin with the policy from `docs/security-model.md`, in Chromium, Firefox and WebKit.
- That each Pyodide file is smaller than 25 MiB, the limit for a static file on Cloudflare.

## Build

1. **Sandbox page** in `sandbox/`, built separately and served from a second origin (another port during development). It has a strict policy and starts a module worker.
2. **Pyodide from our own files.** A script downloads the pinned version, checks the hashes and puts the files into the sandbox build. They are not committed. NumPy loads at the start, other packages when the code imports them. Offer SciPy, SymPy, pandas and scikit-learn.
3. **Python package `yudimath`** as real files with tests: `draw`, `plot`, `plot_parametric`, `plot_implicit`, `plot_surface`, `plot_implicit_3d`, `fill_determinant`, `show_formula`, `draw_matrix`. Same names and arguments as now. Text formulas are compiled in Python with a fixed list of names.
4. **Protocol.** Run, stop, sample more points, progress, result, error. Messages are checked on both sides. Large arrays are transferred, not copied.
5. **New namespace for each run**, containing only the API, NumPy as `np`, `math` and the parameters.
6. **Stop and time limit** by ending the worker. A spare worker is ready.
7. **Curves and surfaces** use phase 2, with Python evaluating whole arrays. Delete `marchingCubes.ts`, `contourFinding.ts` and the calculations in `implicitDrawing.ts` and `surfaceDrawing3D.ts`.
8. **Sliders.** Only the newest value counts. Fewer points while dragging, full quality after.
9. **Errors** with the user's line number, details on request, and a warning when nothing is visible. Show `print` output.
10. Delete `expressionEvaluator.ts`, every `new Function`, `pythonInjection*`, `pythonWrappers` and the old hooks. Remove the lint exceptions.

## Not in this phase

New drawing functions and changes to the renderers beyond reading the new scene.

## Done when

- [ ] `grep -rn "new Function\|eval(" src sandbox worker` finds nothing.
- [ ] Hostile Python in a browser test cannot read the app's storage, reach another address or change the app's page.
- [ ] `while True: pass` stops with the Stop button and after 10 seconds. The page stays usable, and the next run starts in under one second.
- [ ] `exp(x)`, `-x**2`, `asin(x)`, `np.sin(x)`, `pi*x` and `sinh(x)` all plot correctly.
- [ ] The circle that took 9.5 seconds takes less than 0.3 seconds.
- [ ] A slider drag updates a curve at least 20 times a second on the development computer.
- [ ] A variable from one run is not visible in the next.
- [ ] The app makes no request to a third party. A browser test checks it.
