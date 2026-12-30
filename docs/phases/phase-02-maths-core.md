# Phase 2: Maths core

**Goal:** one correct, tested library for transforms, cameras, curves and surfaces in `src/core/math`.

**Depends on:** 1. **Skills:** math, linear-algebra, calculus, analytic-geometry, test-automation.
**Fixes from the review:** M2 to M8, A3 for transforms.

## Build

Pure functions. No React, no DOM, no Three.js.

1. **Transforms.** One affine type for 2D and 3D. Compose, apply, solve the reverse, condition check. Nested frames and their views are one chain of transforms.
2. **Cameras.** 2D view: board to screen and back. 3D camera with z up: project, unproject and ray, matching Three.js.
3. **Curves.** Adaptive sampling of `y = f(x)` and of parametric curves, with breaks. The function is given as a callback that takes many values at once, because Python answers in batches. It may be asynchronous.
4. **Implicit curves.** Marching squares with shared edges, saddles, joined lines and a check for poles.
5. **Surfaces.** A grid mesh for `z = f(x, y)` with breaks, and marching cubes with complete published tables. Shared vertices and gradient normals.
6. **Picking.** Ray against plane, segment, triangle and parallelepiped.
7. **Ticks.** Steps of 1, 2 or 5 times a power of ten, and matching labels.
8. Use the new transforms in the existing app and delete `frameTransforms*.ts`, `coordinates3D.ts`, and the copies of `frameToWorld3D`. The curve and surface code is connected in phases 4 to 6.

## Test against known answers

- Reference values from NumPy and SciPy in `tests/fixtures`, with the script that makes them.
- Property tests with a fixed seed: round trips for random frames, nested up to four deep.
- Circle, ellipse, `x*y = 0`, `1/x = 0`, two separate circles. Sphere and torus: area, volume, closed surface. `tan(x)`, `1/x`, `floor(x)`, a steep but continuous slope.

## Not in this phase

Drawing, formulas as text, and changes the user sees, apart from corrected positions.

## Done when

- [x] Round trips are accurate to a relative 1e-9 for skewed, scaled and nested frames, with zoom and pan.
- [x] Projection agrees with Three.js to 1e-6 pixels for 100 random cameras.
- [x] A circle at grid step h has a radial error below h²/r, and halving h reduces it about four times.
- [x] A sphere at resolution 40 is within 1% of the true area and volume, and every edge belongs to exactly two triangles.
- [x] `1/x = 0` gives no points, and `x*y = 0` gives two crossing lines.
- [x] Each shared transform exists once. A search confirms it.
