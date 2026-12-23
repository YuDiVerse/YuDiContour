# Phase 6: 3D renderer

**Goal:** 3D that works, with z up, correct surfaces and good speed.

**Depends on:** 5. **Skills:** graphics, analytic-geometry, linear-algebra, math.
**Fixes from the review:** G1, G3, G4, G5.

## Build

1. `src/render3d` with one shared WebGL renderer for all 3D frames. Each frame is a rectangle inside it.
2. A 3D frame draws its **own** code as well as the frames nested in it.
3. z up by default. Setting: "Up axis: z or y". It changes the view and labels, not the data.
4. Camera: orbit, pan and zoom to the pointer. Views from the top, front and side, a fit button, and perspective or orthographic projection.
5. Vectors, curves, surfaces, implicit surfaces, points, planes, parallelepipeds and frame grids, all from the scene.
6. Surfaces with height colours, optional grid lines and correct transparency.
7. Labels in 3D move without React.
8. Selection by a ray against the real shape.
9. Drawing a nested 3D frame by choosing a plane, an origin and base vectors.
10. A message when WebGL is missing or lost, and recovery after a loss.
11. Moving the camera does not rebuild geometry. Everything is freed when a frame is deleted. Geometry goes to the graphics card as the flat arrays that phase 4 delivers, without a copy per point.
12. Delete the old 3D files and hooks: all of `src/utils` and `src/hooks/useCanvas3D*`, and the 3D part of `src/components`.

## Not in this phase

Animation over time, VR and export of models.

## Done when

- [x] `plot_surface`, `plot_implicit_3d`, `draw`, `plot_parametric` and `show_formula` are visible in a root 3D frame, in development and in production. You looked at the pictures.
- [x] With the default camera, z points up on the screen.
- [x] An idle 3D board draws 0 frames in 3 seconds.
- [x] The 3D drawing targets in `docs/speed.md` are met on a real graphics card, and `npm run bench` measures them from now on.
- [x] `tan(x+y)`, `tan(x)*cot(y)` and the implicit surface `z = tan(x)` have no walls at their poles. You looked at the pictures.
- [x] Creating and deleting 50 frames returns Three.js `info.memory` to its starting values.
- [x] 20 3D frames on one board all show their contents.
- [x] A click beside a skewed frame, but inside its bounding box, does not select it.
