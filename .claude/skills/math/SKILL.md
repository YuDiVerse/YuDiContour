---
name: math
description: Numerical and mathematical rules shared by all of YuDiMath, covering precision, sampling, expression evaluation, units and conventions. Use for any code that computes or plots numbers. Load linear-algebra, calculus, analytic-geometry or statistics for the details of a field.
---

# Mathematical ground rules

A wrong picture is worse than no picture, because people learn from it.

## Conventions

- Vectors are columns. A frame maps coordinates to its parent with `p = origin + B·c`, where the columns of `B` are the base vectors.
- Right-handed axes, z up. Angles in radians, anticlockwise, seen from the positive end of the axis.
- World y points up and screen y points down. Flip the sign once, at the camera, and nowhere else.
- Python and NumPy decide what an expression means. `**` binds tighter than unary minus, so `-x**2` is `-(x²)`.

## Numbers

- Compare with a tolerance that scales with the data: `|a - b| <= atol + rtol·max(|a|, |b|)`. A fixed `0.001` fails when the user zooms.
- Never invert a matrix to solve a system. Check the condition number and tell the user when it is close to singular.
- Treat `NaN` and infinity as "no value here". Break the curve. Never join across them.
- Sample at integer steps: `x = min + i·h`. Adding `h` again and again drifts.
- Work close to the origin when zoomed in far. Subtract the camera position in double precision before converting to 32-bit floats for the GPU.

## Expressions

- Evaluate user mathematics in Python only. Never with `eval` or `new Function` in JavaScript.
- Never rewrite an expression with text replacement. Replacing `x` also changes `exp(x)` and `max(x, 1)`.
- An expression that cannot be evaluated is an error with a message and a position, not an empty plot.

## Speed

Targets and measurements are in `docs/speed.md`. Speed never excuses a wrong break.

- Each call of the user's function costs a trip into Python. Ask for many values at once and keep the number of rounds low.
- Use flat `Float64Array`s in loops over points or grid nodes, not one small array or object for each.
- Stop refining as soon as the answer is clear, for example when values grow towards a pole.
- Measure before and after. Keep a change only when it helps.

## Checking

Pick at least two: a closed-form answer, an independent NumPy or SciPy result, a property (inverse, symmetry, conservation), or convergence, where halving the step reduces the error at the expected rate.
