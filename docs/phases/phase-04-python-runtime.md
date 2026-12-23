# Phase 4: Python runtime

**Goal:** Python runs in isolation, can be stopped, starts clean each time and meets the targets in [speed.md](../speed.md). All text formulas are evaluated there.

**Depends on:** 3. **Skills:** python-runtime, security, math, calculus.
**Fixes from the review:** S1, S2, S5, M1, M4, M5, M6, M8, M11, M12, M13, P1 to P8, U5.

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
7. **Curves and surfaces** use phase 2, with Python evaluating whole arrays. The code from `src/core/math` runs in the same worker as Python, so a round is a direct call and not a message between pages. Delete `marchingCubes.ts`, `contourFinding.ts` and the calculations in `implicitDrawing.ts` and `surfaceDrawing3D.ts`.
8. **Benchmark first, then speed.** Write `npm run bench` with the cases from `docs/speed.md`, and measure before changing the maths code. Then reduce the rounds, stop early at poles, and use flat number arrays in `curve.ts`, `contour.ts`, `roots.ts`, `surface.ts` and `isosurface.ts`. The tests from phase 2 must still pass without looser tolerances. Do this in commits of its own.
9. **Correct breaks at the limit.** When a curve reaches its point limit, no part is joined across a pole and none is cut where it is smooth. The user is told that the picture is incomplete.
10. **Sliders.** Only the newest value counts. A coarser picture while dragging, full quality after, for all kinds of plots.
11. **Errors** with the user's line number, details on request, and a warning when nothing is visible. Show `print` output.
12. Delete `expressionEvaluator.ts`, every `new Function`, `pythonInjection*`, `pythonWrappers` and the old hooks. Remove the lint exceptions.

## Not in this phase

New drawing functions and changes to the renderers beyond reading the new scene.

## Done when

- [ ] `grep -rn "new Function\|eval(" src sandbox worker` finds nothing.
- [ ] Hostile Python in a browser test cannot read the app's storage, reach another address or change the app's page.
- [ ] `while True: pass` stops with the Stop button and after 10 seconds. The page stays usable, and the next run starts in under one second.
- [ ] `exp(x)`, `-x**2`, `asin(x)`, `np.sin(x)`, `pi*x` and `sinh(x)` all plot correctly.
- [ ] `npm run bench` passes: every calculation target in `docs/speed.md` is met with Python included, and no case needs more than 20 rounds. This includes the circle that took 9.5 seconds.
- [ ] Every case under "Correct breaks" in `docs/speed.md` has the right number of parts, and nothing crosses a pole. `tan(50*x)` gives 319 parts.
- [ ] A slider drag updates curves, parametric curves and implicit curves at least 20 times a second, and surfaces at least 10 times, on the development computer.
- [ ] Unit tests check the number of rounds and points, so that a slower method is noticed in `npm run verify`.
- [ ] A variable from one run is not visible in the next.
- [ ] The app makes no request to a third party. A browser test checks it.
