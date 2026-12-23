---
name: analytic-geometry
description: Analytic geometry in YuDiMath, covering lines, planes, conics, quadrics, distances, intersections, implicit curves and surfaces, and picking with the mouse. Use for contour or surface extraction, hit testing or geometry teaching features.
---

# Analytic geometry

## Implicit curves (marching squares)

- Evaluate once on grid corners and share the values between cells. Place each crossing by linear interpolation, or bisect for more accuracy.
- Two of the sixteen cases are saddles. Decide them with the value at the cell centre.
- Join segments through shared grid edges, so the curve is connected and points are not repeated.
- A sign change is not always a root: `1/x` changes sign at a pole. Check that `|f|` shrinks as you bisect. If it grows, drop the crossing.
- A curve that touches zero without crossing, such as `(x-y)² = 0`, has no sign change. Tell the user instead of showing nothing.
- The old refinement step passed the wrong corner values and made a circle about 76 times less accurate. More work is not more accuracy: measure the error.

## Implicit surfaces (marching cubes)

- Take the complete, published 256-case tables from a tested source. The old table had 103 rows, 12 of them wrong.
- Test with a sphere: area `4πr²`, volume `4πr³/3`, and every edge shared by exactly two triangles.
- Normals come from the gradient of `f`, not from averaged faces.

## Exact objects

- Store a line as point and direction, and a plane as normal and distance. Avoid slope form, which has no vertical lines.
- Classify conics and quadrics through the eigenvalues of the matrix, with a relative tolerance. Include the degenerate cases: a pair of lines, a point, nothing.
- Distances: point to line `|d×(p-a)|/|d|`; point to plane `|n·p - k|/|n|`. For two lines, handle the parallel case separately.

## Picking

- Build a ray from the camera and intersect it with the shape itself. A bounding box around a skewed frame gives false hits.
- Pick the nearest hit in front of the camera. Give curves and points a tolerance in pixels.
