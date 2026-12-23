---
name: calculus
description: Calculus in YuDiMath, covering function plotting, limits, derivatives, integrals, series, gradients, vector fields and differential equations. Use for plot sampling or any calculus teaching feature.
---

# Calculus

## Plotting y = f(x)

- Start with about one sample per two pixels, then split where the curve bends: when the middle point is more than half a pixel from the chord.
- Limit the depth and the total number of points. Sample again when the view changes.
- A steep line is not a jump. At a suspected break, bisect towards it. If the gap between the two sides stays while the interval shrinks, it is a break: lift the pen. Judge this in pixels, not in fixed units.
- Clip near a pole to a little beyond the view. Never draw the vertical join in `tan(x)` or `1/x`.
- Sample both sides of domain edges such as `sqrt(x)` at 0.

## Derivatives and integrals

- Central difference: `h ≈ cbrt(eps)·max(1, |x|)`. A smaller `h` makes it worse. Use a symbolic derivative when one exists.
- At a corner such as `|x|` at 0 the central difference gives 0. Compare both sides and say that the derivative does not exist.
- Riemann sums should show left, right, midpoint and trapezoid, with the error next to an accurate value from `scipy.integrate.quad`. Show the area below the axis as negative.
- Warn when `quad` reports a large error estimate. Improper and divergent integrals need words, not a number.

## Several variables

- The gradient is perpendicular to level curves in the input plane. Do not draw it as an arrow on the surface.
- Scale vector field arrows for the whole field and show the scale. Arrows of equal length hide the magnitude, so say so if you use them.
- Tangent plane: `z = f(a,b) + fx·(x-a) + fy·(y-b)`.

## Series and differential equations

- Show the interval of convergence with a Taylor polynomial. Outside it, more terms make it worse.
- Use `scipy.integrate.solve_ivp` with a stated tolerance. Use Euler only to teach its error.
- Slope fields need the solution curve through the point the user picks. Stiff problems need `Radau` or `BDF`.
