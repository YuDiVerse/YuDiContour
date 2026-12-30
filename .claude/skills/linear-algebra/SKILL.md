---
name: linear-algebra
description: Linear algebra in YuDiMath, covering frames as bases, change of basis, determinants, eigenvectors, projections, SVD and how to show them. Use for frame transforms, matrix visuals or any linear algebra teaching feature.
---

# Linear algebra

## Frames are bases

- Local to parent: `p = o + B·c`. Parent to local: solve `B·c = p - o`.
- The dot products `(p - o)·bᵢ` give the coordinates only when the basis is orthonormal. The old `parentToFrame3D` made this mistake: with a skewed basis `[2,3,4]` came back as `[5,4,4]`.
- Nested frames multiply: `M = M₁·M₂·…`. Compute the chain once and use its inverse for picking.
- Each transform needs a round-trip test with skewed, rotated, scaled and nested frames.
- If `|det B|` is tiny compared with the product of the column lengths, the frame is degenerate. Refuse it and explain why.

## What the pictures must show

| Idea | Correct picture |
|---|---|
| Determinant | Signed area or volume of the image of the unit square or cube. Show the sign through orientation, not only by colour |
| Linear map | The whole grid moves. Straight lines stay straight and the origin stays fixed |
| Eigenvectors | Directions that stay on their own line. For complex eigenvalues say that no real direction exists. Show an eigenspace when a value repeats |
| Rank and null space | The image collapses to a plane, line or point. Draw the null space in the input frame |
| Projection | The residual is perpendicular. Draw the right angle |
| SVD | Rotate or reflect, scale, rotate or reflect: `A = UΣVᵀ`. The unit circle becomes an ellipse with half-axes σᵢ |
| Least squares | `b` projected onto the column space. Use `lstsq`, not the normal equations |

## Traps

- Eigenvectors have no fixed sign or length. Normalise them and keep the sign stable, or arrows flip during an animation.
- Do not animate between two matrices entry by entry when they are rotations. The shape collapses on the way. Interpolate the angle or use the polar decomposition.
- Use `eigh` for symmetric matrices. Rounding can give `eig` tiny imaginary parts.
- Row and column order: NumPy is row-major, `THREE.Matrix4.elements` is column-major, and `Matrix4.set` takes rows.
