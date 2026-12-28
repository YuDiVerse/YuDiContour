# Phase 19: Coordinate systems

**Goal:** a frame can have polar, cylindrical, spherical or logarithmic coordinates, or a mapping of one's own, and everything drawn in it follows.

**Depends on:** 18. **Skills:** math, analytic-geometry, linear-algebra, calculus, graphics.
**Wish:** 2 in [feedback.md](../feedback.md).

## The rule

The numbers in the code are the coordinates of the frame. In a polar frame `draw_points([[2, pi/3]])` is the point with r = 2 at 60°, and `plot('1 + cos(theta)')` is a curve r = f(θ). First comes the mapping, then the base vectors of the frame, as today.

- Curves, lines, areas and surfaces bend with the grid. An arrow is straight between the mapped ends, because it is a vector of the plane.
- Show the owner this rule with four pictures before it is built, because it decides what every function means.

## Build

1. **One new part of a frame**: its coordinate system, with the schema, the limits, the command, undo, files, shared copies, the MCP server and the tools of the assistant. The version of the format goes up. There is no migration.
2. **2D**: polar, with angles in π or degrees as the settings say, and logarithmic for x, y or both, with a base.
3. **3D**: cylindrical (r, θ, z) and spherical (r, θ, φ). The panel shows with a small picture which angle is which, because books differ.
4. **Own mapping**: formulas for x and y, in 3D also z, from u, v, w. Only Python evaluates them, as decision 2 says. Python also gives the lines of the grid.
5. **Grid, numbers and pointer** in the coordinates of the frame. The grid of polar frames gets fewer rays near the middle.
6. **Plots stay fast and right.** Points are placed by what one sees after the mapping, and breaks are found there too. Nothing is joined through r = 0, over the cut of an angle or over a value that has no place, such as a logarithm of 0. Such values are left out, and the user is told how many.
7. **Way back** from a pixel to the coordinates, exact for the systems that we know and calculated for own mappings. Where an own mapping folds, it says that there are several answers. Dragging in phase 20 needs it.
8. **Interface**: a choice in the properties of a frame, in the form for a new one, and one button that shows the same frame with straight axes and moves between both.
9. **Two lessons**: "Why does an area in polar coordinates have an r in it?" with an own mapping and the determinant of its derivative, and "What does a straight line mean on a logarithmic scale?"

## Not in this phase

Frames inside of a frame with bent coordinates. The app says that this is not possible.

## Done when

- [x] Known answers: the length and area of a cardioid, a rose with the right count of leaves, a line on a logarithmic scale, the volume of a sphere, and 1,000 random points there and back. Tests in `tests/sandbox/bent.test.ts` and `tests/core/math/coordinates.test.ts`.
- [x] `tan` in a polar and in a logarithmic frame has the right breaks. Tests in `tests/sandbox/bent.test.ts`, and `npm run bench`.
- [x] New cases in `docs/speed.md` for a polar curve, an own mapping with its grid, and a spherical surface. They meet the targets of the same plot with straight axes.
- [x] Every drawing function works in every system or says why not. A test goes through all of them: `tests/sandbox/systems2d.test.ts` and `systems3d.test.ts`.
- [x] The principal-architect agent has checked both lessons. It found no wrong number and one wrong sentence, which is corrected.
