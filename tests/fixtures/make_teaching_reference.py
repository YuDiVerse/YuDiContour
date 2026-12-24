"""Makes teaching-reference.json, the reference values for the functions that teach maths.

    pip install numpy scipy sympy
    python tests/fixtures/make_teaching_reference.py

Each case has a line of code for a frame and the result that it must give. The results come from SymPy, which
calculates with exact numbers, or from other methods of SciPy than the code under test uses.
"""

import json
from pathlib import Path

import numpy as np
import sympy as sp
from scipy import integrate, linalg, optimize

rng = np.random.default_rng(20261224)
x, y, z, t = sp.symbols("x y z t", real=True)
cases = []


def plain(value):
    if value is None or isinstance(value, str):
        return value
    if isinstance(value, dict):
        return {key: plain(one) for key, one in value.items()}
    if isinstance(value, (list, tuple, np.ndarray, sp.MatrixBase)):
        return [plain(one) for one in (value.tolist() if hasattr(value, "tolist") else value)]
    return float(value)


def case(function, code, expected, mode="2d", tolerance=1e-9):
    cases.append({"function": function, "code": code, "expected": plain(expected), "mode": mode, "tolerance": tolerance})


def numbers(*shape):
    """Such as people write: one digit after the point."""
    return np.round(rng.uniform(-4, 4, shape), 1)


# Linear algebra


def halfway(matrix, part):
    """The rotation of the polar decomposition as a power, from the logarithm of a matrix."""
    rotation, stretch = linalg.polar(matrix)
    return linalg.expm(part * linalg.logm(rotation)).real @ ((1 - part) * np.eye(len(matrix)) + part * stretch)


for size in (2, 3):
    found = 0
    while found < 4:
        matrix = numbers(size, size)
        if np.linalg.det(matrix) < 0.5:
            continue
        found += 1
        case("partway", f"partway({matrix.tolist()}, 0.3)", halfway(matrix, 0.3), f"{size}d")
quarter = sp.Matrix([[sp.cos(sp.pi / 8), -sp.sin(sp.pi / 8)], [sp.sin(sp.pi / 8), sp.cos(sp.pi / 8)]])
case("partway", "partway([[0, -1], [1, 0]], 0.25)", quarter)
case("partway", "partway([[-1, 0], [0, -1]], 0.5)", [[0, -1], [1, 0]])
case("partway", "partway([[0, 0], [0, 0]], 0.25)", [[0.75, 0], [0, 0.75]])
case("partway", "partway([[1, 0], [0, -1]], 0.5)", [[1, 0], [0, 0]])
case("partway", "partway([[1, 0, 0], [0, 1, 0], [0, 0, -1]], 0.25)", np.diag([1, 1, 0.5]), "3d")
case("partway", "partway([[2, 0, 0], [0, 0, 0], [0, 0, 0]], 0.5)", np.diag([1.5, 0.5, 0.5]), "3d")
case("partway", "partway([[0, 0, 0], [0, 0, 0], [0, 0, 0]], 0.5)", np.eye(3) / 2, "3d")
case("partway", "partway([[1, 1], [0, 1]], 0.5, straight=True)", [[1, 0.5], [0, 1]])
case("draw_map", "draw_map([[2, 1], [1, 1]], 1)", [[2, 1], [1, 1]])
case("draw_map", "draw_map([[2, 1], [1, 1]], 0)", np.eye(2))
# A singular matrix ends on a line
case("draw_map", "np.linalg.det(draw_map([[1, 2], [2, 4]]))", 0)
for rows in ([[2, 1], [0, 1]], [[0, 1], [1, 0]], [[0.1, 0.2], [0.3, 0.6]], [[1, 2, 3], [4, 5, 6], [7, 8, 9]], [[0, 1, 0], [1, 0, 0], [0, 0, 2]], [[0.5, 1, 0], [2, 0.1, 3], [1, 1, 1]]):
    exact = sp.Matrix([[sp.Rational(str(value)) for value in row] for row in rows])
    case("fill_determinant", f"fill_determinant({rows}, sign=True)", exact.det(), f"{len(rows)}d", 1e-14)


def eigen(rows):
    """Exact eigenvalues, and the projection on each space, which does not depend on the vectors that span it."""
    matrix = sp.Matrix(rows)
    result = []
    for value, _, vectors in matrix.eigenvects():
        if not value.is_real:
            continue
        basis = sp.Matrix.hstack(*vectors)
        shadow = basis * (basis.T * basis).inv() * basis.T
        result.append((float(value), np.array(shadow.evalf(30), dtype=float), len(vectors)))
    result.sort(key=lambda one: -one[0])
    return {"values": [value for value, _, count in result for _ in range(count)], "shadow": sum((shadow for _, shadow, _ in result), np.zeros(matrix.shape))}


READ_EIGEN = "(lambda found: {'values': [value for value, _ in found], 'shadow': sum((np.outer(v, v) for _, v in found), np.zeros((SIZE, SIZE)))})(draw_eigenvectors(MATRIX))"
for rows in (
    [[2, 1], [1, 2]], [[1, 2], [3, 2]], [[4, -2], [1, 1]],
    [[3, 1], [0, 3]], [[3, 0], [0, 3]], [[0, -1], [1, 0]], [[1, 2], [2, 4]], [[0, 0], [0, 0]], [[5, 4], [-1, 1]],
    [[2, 0, 0], [0, 3, 4], [0, 4, 9]], [[2, 1, 0], [0, 2, 1], [0, 0, 2]], [[2, 0, 0], [0, 2, 0], [0, 0, 5]],
    [[0, -1, 0], [1, 0, 0], [0, 0, 1]], [[1, 1, 1], [1, 1, 1], [1, 1, 1]], [[5, 4, 2], [0, 1, -1], [-1, -1, 3]],
):  # fmt: skip
    case("draw_eigenvectors", READ_EIGEN.replace("SIZE", str(len(rows))).replace("MATRIX", str(rows)), eigen(rows), f"{len(rows)}d", 1e-7)

for rows in ([[1, 2], [2, 4]], [[1, 2], [2, 3]], [[0, 0]], [[0.1, 0.2], [0.3, 0.6]], [[1, 2, 3], [4, 5, 6], [7, 8, 9]], [[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[1, 2, 3]]):
    exact = sp.Matrix([[sp.Rational(str(value)) for value in row] for row in rows])
    mode = "3d" if len(rows[0]) == 3 else "2d"
    case("draw_span", f"draw_span({rows})", exact.rank(), mode)
    case("draw_null_space", f"draw_null_space({rows})", len(exact.nullspace()), mode)
    if len(rows) > 1:
        case("draw_column_space", f"draw_column_space({rows})", exact.rank(), mode)

for size in (2, 3):
    for _ in range(3):
        vector, plane = numbers(size), numbers(size - 1, size)
        # The nearest point of the line or the plane, by minimising the distance
        parts = np.linalg.lstsq(plane.T, vector, rcond=None)[0]
        case("draw_projection", f"draw_projection({vector.tolist()}, {plane.tolist()})", parts @ plane, f"{size}d")
case("draw_projection", "draw_projection([2, 3], [0, 0])", [0, 0])
case("draw_projection", "draw_projection([2, 3], [4, 6])", [2, 3])
case("draw_projection", "draw_projection([1, 2, 3], [[1, 0, 0], [2, 0, 0]])", [1, 0, 0], "3d")

for degree in (1, 2, 3):
    points = numbers(7, 2)
    a = sp.symbols(f"a0:{degree + 1}")
    error = sum((sum(a[k] * sp.Rational(str(p)) ** (degree - k) for k in range(degree + 1)) - sp.Rational(str(q))) ** 2 for p, q in points.tolist())
    solved = sp.solve([sp.diff(error, one) for one in a], a)
    case("draw_least_squares", f"draw_least_squares({points.tolist()}, {degree})", [solved[one] for one in a])
case("draw_least_squares", "draw_least_squares([[0, 1], [0, 3], [2, 5]])", [1.5, 2])

for size in (2, 3):
    vector, basis = numbers(size), numbers(size, size)
    exact = sp.Matrix(basis.tolist()).applyfunc(lambda one: sp.nsimplify(round(one, 1))).LUsolve(sp.Matrix([sp.nsimplify(round(one, 1)) for one in vector.tolist()]))
    case("draw_coordinates", f"draw_coordinates({vector.tolist()}, {basis.tolist()})", list(exact), f"{size}d")

READ_SVD = "(lambda u, s, v: {'sizes': s, 'again': u @ np.diag(s) @ v, 'turn': [np.linalg.det(v), abs(np.linalg.det(u))]})(*draw_svd(MATRIX))"
for rows in ([[2, 1], [0, 1]], [[1, 2], [2, 4]], [[0, 1], [1, 0]], [[1, 2, 0], [0, 1, 3], [1, 0, -1]], [[0, 0], [0, 0]]):
    squares = [value for value, count in sp.Matrix(rows).T.multiply(sp.Matrix(rows)).eigenvals().items() for _ in range(count)]
    sizes = sorted((float(sp.sqrt(sp.re(sp.N(value, 40)))) for value in squares), reverse=True)
    case("draw_svd", READ_SVD.replace("MATRIX", str(rows)), {"sizes": sizes, "again": rows, "turn": [1, 1]}, f"{len(rows)}d", 1e-8)

for _ in range(2):
    a, b = numbers(3), numbers(3)
    case("draw_cross", f"draw_cross({a.tolist()}, {b.tolist()})", list(sp.Matrix(a.tolist()).cross(sp.Matrix(b.tolist()))), "3d")
case("draw_cross", "draw_cross([1, 2, 3], [-2, -4, -6])", [0, 0, 0], "3d")

# Calculus

for formula, places in {
    "x**2/4": [2, 0], "sin(x)*exp(-x/3)": [1.3], "sqrt(x + 5)": [-2.5], "atan(x)/x": [2.0], "x**x": [1.7],
    "log(1 + x**2)": [0.0, 3.0], "tan(x)": [1.2], "cosh(x) - sinh(2*x)": [-1.1], "asin(x/3)": [1.0], "1/(1 + x**2)": [1.0],
    "tanh(x)**3": [0.4], "acos(x/4)": [-3], "asinh(x)": [2], "exp(sin(x))": [5.0], "x**(-3)": [-1.5], "(x + 1)**2.5": [1],
}.items():  # fmt: skip
    exact = sp.sympify(formula)
    for place in places:
        case("plot_tangent", f"plot_tangent('{formula}', {place})", sp.N(sp.diff(exact, sp.Symbol("x")).subs("x", sp.nsimplify(place)), 20))
        order = 6
        series = [sp.N(sp.diff(exact, sp.Symbol("x"), k).subs("x", sp.nsimplify(place)) / sp.factorial(k), 20) for k in range(order + 1)]
        case("plot_taylor", f"plot_taylor('{formula}', {place}, {order}, -5, 5)", series, tolerance=1e-10)
case("plot_tangent", "plot_tangent(lambda x: math.sin(x), 1)", sp.cos(1), tolerance=1e-7)
case("plot_tangent", "plot_tangent('abs(x)', 0)", float("nan"))
case("plot_tangent", "plot_tangent('abs(x)', -2)", -1)
case("plot_tangent", "plot_tangent('cbrt(x)', 0)", float("nan"))
case("plot_tangent", "plot_tangent('cbrt(x)', -8)", 1 / 12)
case("plot_tangent", "plot_tangent('floor(x)', 1)", float("nan"))
case("plot_tangent", "plot_tangent('1/x', 0)", float("nan"))
case("plot_tangent", "plot_tangent('where(x < 1, x**2, 2*x - 1)', 1)", 2, tolerance=1e-6)
case("plot_tangent", "plot_tangent('where(x < 1, x**2, 3*x - 2)', 1)", float("nan"))
case("plot_taylor", "plot_taylor('1/(1 - x)', 0, 5, -2, 2, radius=1)", [1] * 6)
case("plot_taylor", "plot_taylor('7', 0, 2, -2, 2)", [7, 0, 0])

f = {"x**2/4": (0, 4), "sin(x)": (0, 5), "x**3 - 2*x": (-2, 1.5), "exp(-x**2)": (-1, 2)}
for formula, (start, end) in f.items():
    exact = sp.sympify(formula)
    symbol = sp.Symbol("x")
    a, b = sp.nsimplify(start), sp.nsimplify(end)
    whole = sp.integrate(exact, (symbol, a, b))
    n = 7
    step = (b - a) / n
    at = lambda k: exact.subs(symbol, a + k * step)
    sums = {
        "left": sum(at(k) for k in range(n)) * step, "right": sum(at(k + 1) for k in range(n)) * step,
        "midpoint": sum(at(k + sp.Rational(1, 2)) for k in range(n)) * step, "trapezoid": sum(at(k) + at(k + 1) for k in range(n)) * step / 2,
    }  # fmt: skip
    for kind, value in sums.items():
        case("plot_riemann", f"plot_riemann('{formula}', {start}, {end}, {n}, '{kind}')", [sp.N(value, 20), sp.N(value - whole, 20)], tolerance=1e-10)
# A jump inside, where the integral is still known
case("plot_riemann", "plot_riemann('floor(x)', 0, 3, 3, 'left')", [3, 0], tolerance=1e-9)
# No value at the left end, and no integral
case("plot_riemann", "plot_riemann('1/x', 0, 1, 4, 'left')", [float("nan")] * 2)
case("plot_riemann", "plot_riemann('1/x', -1, 2, 4, 'midpoint')", [sum(0.75 / (-1 + 0.75 * (k + 0.5)) for k in range(4)), float("nan")])

for formula, other, start, end in (("4 - x**2/4", "x/2", -4, 3), ("sin(x)", "cos(x)", 0, 6), ("x", "x", -1, 2), ("x**3", "x", -1.5, 1)):
    gap = sp.lambdify(sp.Symbol("x"), sp.sympify(f"({formula}) - ({other})"), "numpy")
    roots = [optimize.brentq(gap, p, q) for p, q in zip(np.linspace(start, end, 700)[:-1], np.linspace(start, end, 700)[1:]) if gap(p) * gap(q) < 0]
    edges = [start, *roots, end]
    area = sum(abs(integrate.quad(gap, p, q, epsabs=1e-13)[0]) for p, q in zip(edges[:-1], edges[1:]))
    case("fill_between", f"fill_between('{formula}', '{other}', {start}, {end})", area)

# |x² - 4| < 1 up to sqrt(5) - 2, and |3x - 3| < 0.6 up to 0.2
case("plot_limit", "plot_limit('x**2', 2, 4, 1)", sp.sqrt(5) - 2)
case("plot_limit", "plot_limit('3*x', 1, 3, 0.6)", 0.2)
case("plot_limit", "plot_limit('sin(x)/x', 0, 1, 0.2)", sp.nsolve(sp.sin(t) / t - sp.Rational(4, 5), 1))
case("plot_limit", "plot_limit('(1 - cos(x))/x**2', 0, 0.5, 0.01)", sp.nsolve((1 - sp.cos(t)) / t**2 - sp.Rational(49, 100), 0.5))
case("plot_limit", "plot_limit('x', 0, 0, 1e-5)", 1e-5)
# Not the limit, a jump, no limit, and a function with only one side
case("plot_limit", "plot_limit('x**2', 2, 5, 0.5)", 0)
case("plot_limit", "plot_limit('sign(x)', 0, 1, 0.5)", 0)
case("plot_limit", "plot_limit('sin(1/x)', 0, 0, 0.5)", 0)
case("plot_limit", "plot_limit('sqrt(x)', 0, 0, 0.5)", 0.25)

for formula, place in (("x**2/4 + y**2", (2, 1)), ("x*y", (-1.5, 0.5)), ("exp(-x**2 - y**2)", (0.3, -0.7)), ("sin(x*y) + x**3/9", (1.1, 2.0))):
    exact = sp.sympify(formula)
    gradient = [sp.N(sp.diff(exact, sp.Symbol(name)).subs({"x": place[0], "y": place[1]}), 20) for name in "xy"]
    case("plot_gradient", f"plot_gradient('{formula}', {list(place)})", gradient)
    case("plot_tangent_plane", f"plot_tangent_plane('{formula}', {list(place)})", gradient, "3d")
case("plot_gradient", "plot_gradient('x**2 - y**2', [0, 0])", [0, 0])
case("plot_gradient", "plot_gradient(lambda x, y: math.sin(x)*y, [1, 2])", [2 * sp.cos(1), sp.sin(1)], tolerance=1e-7)
# The tip of a cone, and a fold that only the diagonal shows
case("plot_tangent_plane", "plot_tangent_plane('sqrt(x**2 + y**2)', [0, 0])", [float("nan")] * 2, "3d")
case("plot_levels", "plot_levels('x**2 + y**2', -3, 3, -3, 3, [4, 1, 1])", [1, 4])
case("plot_levels", "plot_levels('3 + 0*x', -3, 3, -3, 3)", [])

for formula, (p, q), end in (("x - y", (0, 2), 5), ("y*cos(x)", (0, 1), 6), ("-x/(y + 3)", (0, 2), 3), ("sin(x*y)", (-1, 1), 4)):
    right = sp.lambdify((sp.Symbol("x"), sp.Symbol("y")), sp.sympify(formula), "numpy")
    found = integrate.solve_ivp(lambda s, v: [right(s, v[0])], (p, end), [q], method="Radau", rtol=1e-11, atol=1e-12)
    case("plot_solution", f"plot_solution('{formula}', [{p}, {q}], -1, {end})", found.y[0, -1], tolerance=1e-6)
case("plot_solution", "plot_solution('y', [0, 1], -1, 3)", sp.exp(3), tolerance=1e-7)
# y = 1/(1 - x) has a pole at 1
case("plot_solution", "plot_solution('y**2', [0, 1], -1, 3)", float("nan"))

for formula in ("4 - (x**2 + y**2)/4", "x*y", "sin(x) + y"):
    height = sp.lambdify((sp.Symbol("x"), sp.Symbol("y")), sp.sympify(formula), "numpy")
    volume = sum(height(-2 + 3 / 5 * (i + 0.5), 2 / 5 * (j + 0.5)) * 6 / 25 for i in range(5) for j in range(5))
    case("plot_columns", f"plot_columns('{formula}', -2, 1, 0, 2, 5)", volume, "3d")
case("plot_columns", "plot_columns('1/x', -1, 1, 0, 1, 3)", float("nan"), "3d")
case("plot_field", "plot_field(['-y', 'x'], -5, 5, -5, 5, 11)", 0.9 / sp.sqrt(50))
case("plot_field", "plot_field(['0', '0'], -5, 5, -5, 5)", 0)
case("plot_field", "plot_field(['-y', 'x', '1'], -3, 3, -3, 3, 7, z=[-3, 3])", 0.9 / sp.sqrt(19), "3d")

# Analytic geometry

case("draw_segment", "draw_segment([-2, 1], [3, 2])", sp.sqrt(26))
case("draw_segment", "draw_segment([1, 1, 1], [1, 1, 1])", 0, "3d")


def line(place, along):
    return f"draw_line({np.asarray(place).tolist()}, {np.asarray(along).tolist()})"


def plane(normal, offset):
    return f"draw_plane({np.asarray(normal).tolist()}, {offset})"


def shortest(first, second, count):
    """The distance between two shapes, given as functions of `count` numbers in all, by minimising it."""
    residual = lambda v: first(v) - second(v)
    return np.linalg.norm(residual(optimize.least_squares(residual, np.zeros(count), xtol=1e-15, ftol=1e-15, gtol=1e-15).x))


for size in (2, 3):
    for _ in range(3):
        p, u, q, v = numbers(4, size)
        between = shortest(lambda s: p + s[0] * u, lambda s: q + s[1] * v, 2)
        case("draw_distance", f"draw_distance({line(p, u)}, {line(q, v)})", between, f"{size}d", 1e-7)
        case("draw_distance", f"draw_distance({p.tolist()}, {line(q, v)})", shortest(lambda s: p, lambda s: q + s[0] * v, 1), f"{size}d", 1e-7)
        if size == 2:
            solved = sp.Matrix([[u[0], -v[0]], [u[1], -v[1]]]).LUsolve(sp.Matrix(q - p))
            case("draw_intersection", f"draw_intersection({line(p, u)}, {line(q, v)})", p + float(solved[0]) * u)
        cosine = sp.Matrix(u).dot(sp.Matrix(v)) / sp.Matrix(u).norm() / sp.Matrix(v).norm()
        case("draw_angle", f"draw_angle({u.tolist()}, {v.tolist()})", sp.acos(cosine), f"{size}d")
        case("draw_angle", f"draw_angle({line(p, u)}, {line(q, v)})", sp.acos(abs(cosine)), f"{size}d")
case("draw_distance", f"draw_distance({line([0, 0], [1, 1])}, {line([0, 2], [-2, -2])})", sp.sqrt(2))
case("draw_distance", f"draw_distance({line([1, 0, 0], [0, 0, 1])}, {line([4, 4, 7], [0, 0, -3])})", 5, "3d")
case("draw_distance", f"draw_distance({line([0, 0, 0], [1, 0, 0])}, {line([0, 0, 2], [0, 1, 0])})", 2, "3d")
case("draw_intersection", f"draw_intersection({line([0, 0], [1, 1])}, {line([0, 2], [-2, -2])})", None)
case("draw_intersection", f"draw_intersection({line([0, 0, 0], [1, 0, 0])}, {line([0, 0, 2], [0, 1, 0])})", None, "3d")
case("draw_intersection", f"draw_intersection(None, {line([0, 2], [-2, -2])})", None)
case("draw_angle", "draw_angle([1, 0], [-2, 0])", sp.pi)
case("draw_angle", "draw_angle([1, 2], [2, 4])", 0)
case("draw_angle", "draw_angle([1, 0], [0, 3])", sp.pi / 2)
case("draw_angle", "draw_angle([1, 0], [1, 1e-9])", 1e-9, tolerance=1e-15)

for _ in range(3):
    p, u, m, n = numbers(4, 3)
    c, d = numbers(2)
    first, second = sp.Plane(sp.Point3D(*(m * c / (m @ m))), normal_vector=m.tolist()), n
    s = (c - m @ p) / (m @ u)
    case("draw_intersection", f"draw_intersection({line(p, u)}, {plane(m, c)})", p + s * u, "3d")
    case("draw_distance", f"draw_distance({p.tolist()}, {plane(m, c)})", abs(m @ p - c) / np.linalg.norm(m), "3d")
    case("draw_angle", f"draw_angle({line(p, u)}, {plane(m, c)})", np.arcsin(abs(m @ u) / np.linalg.norm(m) / np.linalg.norm(u)), "3d")
    case("draw_angle", f"draw_angle({plane(n, d)}, {plane(m, c)})", np.arccos(abs(m @ n) / np.linalg.norm(m) / np.linalg.norm(n)), "3d")
    # Both equations on the line, and its direction
    read = f"(lambda l: [np.array({m.tolist()}) @ (l.point + 2*l.direction), np.array({n.tolist()}) @ (l.point - l.direction)])(draw_intersection({plane(m, c)}, {plane(n, d)}))"
    case("draw_intersection", read, [c, d], "3d")
    k, e = numbers(3), numbers(1)[0]
    case("draw_intersection", f"draw_intersection(draw_intersection({plane(m, c)}, {plane(n, d)}), {plane(k, e)})", np.linalg.solve([m, n, k], [c, d, e]), "3d", 1e-8)
case("draw_distance", f"draw_distance({plane([1, 2, 2], 3)}, {plane([-2, -4, -4], 12)})", 3, "3d")
case("draw_distance", f"draw_distance({line([0, 0, 5], [1, 1, 0])}, {plane([0, 0, 2], 4)})", 3, "3d")
case("draw_distance", f"draw_distance({plane([1, 0, 0], 3)}, {plane([0, 1, 0], 12)})", 0, "3d")
case("draw_intersection", f"draw_intersection({plane([1, 2, 2], 3)}, {plane([2, 4, 4], 3)})", None, "3d")
case("draw_intersection", f"draw_intersection({line([0, 0, 5], [1, 1, 0])}, {plane([0, 0, 2], 4)})", None, "3d")

root = sp.sqrt(3)
case("draw_intersection", "draw_intersection(draw_line([0, 1], [1, 0]), draw_circle([0, 0], 2))", [[-root, 1], [root, 1]])
case("draw_intersection", "draw_intersection(draw_line([0, 2], [1, 0]), draw_circle([0, 0], 2))", [[0, 2]])
case("draw_intersection", "draw_intersection(draw_line([0, 3], [1, 0]), draw_circle([0, 0], 2))", None)
# x = 1 from both equations, then y = ±sqrt(3)
case("draw_intersection", "sorted(draw_intersection(draw_circle([0, 0], 2), draw_circle([2, 0], 2)).tolist())", [[1, -root], [1, root]])
case("draw_intersection", "draw_intersection(draw_circle([0, 0], 2), draw_circle([5, 0], 3))", [[2, 0]])
case("draw_intersection", "draw_intersection(draw_circle([0, 0], 5), draw_circle([1, 0], 1))", None)
case("draw_circle", "draw_circle([1, 1], 2)", [[1, 1], 2, None])


def turned(name, equation, angle, shift, letters=(x, y)):
    """The same curve in another place, so that its axes are not those of the frame. The numbers are rounded only at the end."""
    c, s = sp.Rational(3, 5), sp.Rational(4, 5)
    if not angle:
        c, s = sp.Integer(1), sp.Integer(0)
    p, q = x - shift[0], y - shift[1]
    moved = sp.expand(equation.subs({x: c * p + s * q, y: -s * p + c * q}, simultaneous=True))
    return str(moved), lambda place: [shift[0] + c * place[0] - s * place[1], shift[1] + s * place[0] + c * place[1]]


READ_CONIC = "(lambda c: {'name': c.name, 'center': c.center, 'axes': c.axes, 'foci': sorted(np.round(c.foci, 12).tolist()), 'eccentricity': c.eccentricity})(plot_conic('EQUATION'))"
for angle, shift in ((False, (0, 0)), (True, (1, -2))):
    for name, equation, center, axes, foci, eccentricity in (
        ("Ellipse", x**2 / 9 + y**2 / 4 - 1, (0, 0), [3, 2], [(-sp.sqrt(5), 0), (sp.sqrt(5), 0)], sp.sqrt(5) / 3),
        ("Ellipse", 1 - x**2 - y**2 / 25, (0, 0), [5, 1], [(0, -sp.sqrt(24)), (0, sp.sqrt(24))], sp.sqrt(24) / 5),
        ("Circle", 3 * x**2 + 3 * y**2 - 12, (0, 0), [2, 2], [(0, 0)], 0),
        ("Hyperbola", x**2 / 4 - y**2 - 1, (0, 0), [2, 1], [(-sp.sqrt(5), 0), (sp.sqrt(5), 0)], sp.sqrt(5) / 2),
        ("Hyperbola", x**2 / 4 - y**2 + 1, (0, 0), [1, 2], [(0, -sp.sqrt(5)), (0, sp.sqrt(5))], sp.sqrt(5)),
        ("Parabola", x**2 - 4 * y, None, [], [(0, 1)], 1),
        ("Parabola", y**2 + 2 * x - 6, None, [], [(sp.Rational(5, 2), 0)], 1),
        ("Point", x**2 + 2 * y**2, (0, 0), [], [], None),
        ("Nothing", x**2 + 2 * y**2 + 1, None, [], [], None),
        ("Two lines that cross", x**2 - 4 * y**2, (0, 0), [], [], None),
        ("Two parallel lines", x**2 - 4, None, [], [], None),
        ("Line, counted twice", x**2, None, [], [], None),
        ("Nothing", x**2 + 4, None, [], [], None),
    ):
        text, place = turned(name, equation, angle, shift)
        case("plot_conic", READ_CONIC.replace("EQUATION", text), {
            "name": name, "center": center and place(center), "axes": axes, "foci": sorted(plain(place(one)) for one in foci), "eccentricity": eccentricity,
        }, tolerance=1e-7)  # fmt: skip
case("plot_conic", "plot_conic('2*x - y + 1').name", "Line")

READ_QUADRIC = "(lambda q: [q.name, q.center, q.axes])(plot_quadric('EQUATION', -5, 5, -5, 5, -5, 5, resolution=12))"
for name, equation, center, axes in (
    ("Sphere", x**2 + y**2 + z**2 - 9, (0, 0, 0), [3, 3, 3]),
    ("Ellipsoid", 1 - x**2 - y**2 / 4 - z**2 / 9, (0, 0, 0), [3, 2, 1]),
    ("Point", x**2 + y**2 + 2 * z**2, (0, 0, 0), []),
    ("Nothing", x**2 + y**2 + z**2 + 1, None, []),
    ("Hyperboloid of one sheet", x**2 + y**2 - z**2 - 1, (0, 0, 0), [1, 1, 1]),
    ("Hyperboloid of two sheets", x**2 + y**2 - z**2 + 1, (0, 0, 0), [1, 1, 1]),
    ("Cone", x**2 + y**2 - z**2, (0, 0, 0), []),
    ("Circular paraboloid", x**2 + y**2 - z, None, []),
    ("Elliptic paraboloid", x**2 + 4 * y**2 + z, None, []),
    ("Hyperbolic paraboloid", x**2 - y**2 - z, None, []),
    ("Circular cylinder", x**2 + y**2 - 4, None, []),
    ("Elliptic cylinder", x**2 + 2 * y**2 - 4, None, []),
    ("Hyperbolic cylinder", x**2 - y**2 - 4, None, []),
    ("Parabolic cylinder", x**2 - y, None, []),
    ("Line", x**2 + y**2, None, []),
    ("Two planes that cross", x**2 - y**2, None, []),
    ("Two parallel planes", x**2 - 4, None, []),
    ("Plane, counted twice", x**2, None, []),
    ("Plane", x + y + z - 1, None, []),
):  # fmt: skip
    case("plot_quadric", READ_QUADRIC.replace("EQUATION", str(equation)), [name, center, axes], "3d", 1e-7)
    # Turned by a matrix with fractions, and moved
    turn = sp.Matrix([[1, 2, 2], [2, 1, -2], [2, -2, 1]]) / 3
    shift = sp.Matrix([1, -1, 2])
    moved = sp.expand(equation.subs(dict(zip((x, y, z), turn.T * (sp.Matrix([x, y, z]) - shift))), simultaneous=True))
    case("plot_quadric", READ_QUADRIC.replace("EQUATION", str(moved)), [name, center and list(shift), axes], "3d", 1e-6)

# Not a number is a text here, because JSON has none
text = json.dumps(cases, separators=(",", ":")).replace("NaN", '"nan"')
Path(__file__).with_name("teaching-reference.json").write_text(text.replace('},{"function"', '},\n{"function"') + "\n", encoding="utf-8", newline="\n")
print(len(cases), "cases for", len({one["function"] for one in cases}), "functions")
