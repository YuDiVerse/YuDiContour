# Phase 5: 2D renderer

**Goal:** sharp, correct and fast 2D drawing from the scene.

**Depends on:** 4. **Skills:** graphics, math, linear-algebra, calculus.
**Fixes from the review:** G6, P3 for drawing, A1 for 2D.

## Build

1. `src/render2d`: board grid, frame grids, axes, labels, vectors, curves, filled areas, points, matrices and formulas. One renderer per scene type, listed in one table.
2. Draw on demand. Nothing runs while the board is still.
3. Zoom from 1e-6 to 1e6 without jumps in grid step or label errors.
4. Ask Python for more points after a zoom, and keep the old curve until they arrive.
5. Labels of the board and of frames do not overlap. Board labels fade behind frames.
6. Light and dark theme from shared colour values.
7. Pointer input in one place for mouse, touch and pen: pan, zoom at the pointer, pinch, select, move and resize a frame, draw a frame.
8. Hover shows the coordinates in the frame's own system.
9. Formulas with KaTeX: `trust: false`, limits on size and expansion, cached.
10. The unit square and grid can show the effect of the base vectors, because this is the core idea of the app.
11. Delete the old 2D drawing files and hooks.

## Not in this phase

3D and a new panel layout.

## Done when

- [ ] An idle board draws 0 frames in 3 seconds.
- [ ] The 2D drawing targets in `docs/speed.md` are met, and `npm run bench` measures them from now on.
- [ ] Text and lines are sharp at a pixel ratio of 2. You looked at a screenshot.
- [ ] `tan(x)`, `cot(x)`, `1/x` and `floor(x)` have no false vertical lines at three zoom levels, as a graph, as a parametric curve and as an implicit curve. You looked at the screenshots.
- [ ] A point placed in a skewed, nested frame is within one pixel of the position calculated by hand.
- [ ] Touch pan and pinch work in a browser test.
- [ ] Hostile formulas such as `\href{javascript:...}` and endless expansion do no harm.
