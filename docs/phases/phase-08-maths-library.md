# Phase 8: Linear algebra, calculus and geometry

**Goal:** the ideas that are hard to see on paper become one line of Python and a guided example.

**Depends on:** 7. **Skills:** linear-algebra, calculus, analytic-geometry, math, graphics.

## Build

Small functions that work together. Each has a docstring, a reference entry, an example and a test with a known answer. Final names are your decision; keep them short and consistent.

**Linear algebra:** show a matrix as a map of the grid, with a slider from the identity to the matrix. Eigenvectors. Span, column space and null space. Projection and least squares. Change of basis between two frames. Determinant with sign in 2D and 3D. SVD in steps. Cross product.

**Calculus:** tangent and derivative. Riemann sums of four kinds with the error. Area between curves. Limits with an epsilon-delta band. Taylor polynomials with the interval of convergence. Gradient, level curves and tangent plane. Vector fields. Slope fields and solutions of differential equations. Double integrals as columns.

**Analytic geometry:** line, plane, circle, conic from its equation with foci and axes, quadrics with their name, intersections, distances with the shortest segment, angles.

**Lessons:** a lesson is a board with short text steps. Each step can set parameters, the camera and the visible objects. Write 12 lessons, four per field. Each starts with a question and ends with something to try.

Suggested: Why does the determinant become 0? What stays on its line? Change of basis. Least squares as a shadow. What a derivative is. Adding up rectangles. When a Taylor series fails. Gradient and level curves. Cutting a cone. When planes meet. Distance between two lines. Names of quadrics.

## Not in this phase

Statistics and data (phase 14), and lessons written by users.

## Done when

- [ ] Every function has a test against a closed form or an independent SciPy or SymPy result, including one degenerate case: a repeated or complex eigenvalue, parallel lines, a singular matrix.
- [ ] The principal-architect agent has checked the statements in all 12 lessons, and mistakes are fixed.
- [ ] A browser test opens each lesson, goes through every step and finds no error and no empty frame.
- [ ] You looked at a picture of each lesson.
- [ ] Each new kind of plot has a case and a target in `docs/speed.md`, and `npm run bench` passes. Vector fields, slope fields and the animated grid are among them.
- [ ] Rotations do not collapse during the change from the identity to the matrix.
