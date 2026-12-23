"""Makes math-reference.json, the reference values for tests/core/math.

    pip install numpy scipy
    python tests/fixtures/make_math_reference.py

It uses other methods than the code under test: homogeneous matrices instead of composed frames,
elliptic integrals instead of polylines, and optimisation instead of geometric formulas.
"""
import json
from pathlib import Path

import numpy as np
from scipy import integrate, optimize, special

rng = np.random.default_rng(20261223)


def basis(n):
    """Skewed base vectors with lengths between 0.01 and 100, as columns."""
    while True:
        b = rng.normal(size=(n, n))
        b /= np.linalg.norm(b, axis=0)
        if np.linalg.cond(b) < 50:
            return b * 10 ** rng.uniform(-2, 2, size=n)


def homogeneous(b, origin):
    n = len(origin)
    m = np.eye(n + 1)
    m[:n, :n] = b
    m[:n, n] = origin
    return m


def chain(n, depth):
    """The way from the innermost frame to the board, as the app defines it."""
    frames = []
    total = np.eye(n + 1)
    for level in range(depth):
        b, origin = basis(n), rng.uniform(-10, 10, n)
        center, zoom = rng.uniform(-5, 5, n), 10 ** rng.uniform(-1, 1)
        frames.append({"origin": origin.tolist(), "basis": b.T.tolist(), "center": center.tolist(), "zoom": zoom})
        placement = homogeneous(b, origin)
        view = homogeneous(np.eye(n) * zoom, -zoom * center)
        # A frame inside: to the parent's coordinates, apply the parent's view, and back
        total = total @ placement @ view @ (np.linalg.inv(placement) if level < depth - 1 else np.eye(n + 1))
    points = rng.uniform(-10, 10, (3, n))
    board = (total @ np.c_[points, np.ones(3)].T)[:n].T
    return {"frames": frames, "points": points.tolist(), "board": board.tolist()}


def condition(n):
    b = rng.normal(size=(n, n)) * 10 ** rng.uniform(-6, 6, size=n)
    if rng.random() < 0.5:
        b[:, 1] = b[:, 0] * rng.uniform(-3, 3) + 10 ** rng.uniform(-6, 0) * b[:, 1]
    unit = b / np.linalg.norm(b, axis=0)
    return {"basis": b.T.tolist(), "condition": np.linalg.cond(unit, 1)}


def ray_box():
    b, origin = basis(3), rng.uniform(-3, 3, 3)
    size = np.linalg.norm(b, axis=0).max()
    target = origin + b @ rng.uniform(-0.2, 1.2, 3)
    start = target + rng.normal(size=3) * size * 2
    direction = target - start
    # 0 <= B^-1 (start + t direction - origin) <= 1 and t >= 0, as a linear program in t
    inverse = np.linalg.inv(b)
    slope, offset = inverse @ direction, inverse @ (start - origin)
    limits = dict(A_ub=np.r_[slope, -slope][:, None], b_ub=np.r_[1 - offset, offset], bounds=[(0, None)])
    first = optimize.linprog([1], **limits)
    last = optimize.linprog([-1], **limits)
    inside = bool(np.all((offset > 0) & (offset < 1)))
    t = None if not first.success else float(last.x[0] if inside else first.x[0])
    return {"origin": origin.tolist(), "basis": b.T.tolist(), "start": start.tolist(), "direction": direction.tolist(), "t": t}


def ray_segment():
    start, direction, a, b = rng.normal(size=(4, 3))
    result = optimize.lsq_linear(np.c_[direction, a - b], a - start, bounds=([0, 0], [np.inf, 1]), tol=1e-15)
    distance = np.linalg.norm(start + result.x[0] * direction - a - result.x[1] * (b - a))
    return {"start": start.tolist(), "direction": direction.tolist(), "a": a.tolist(), "b": b.tolist(), "distance": distance}


def quad(f, a, b):
    return integrate.quad(f, a, b, epsabs=1e-13, epsrel=1e-13, limit=500)[0]


def area(fx, fy, x, y):
    return integrate.dblquad(lambda v, u: np.sqrt(1 + fx(u, v) ** 2 + fy(u, v) ** 2), *x, *y, epsabs=1e-11)[0]


def ellipsoid_area(a, b, c):
    def element(u, v):
        s, k = np.sin(u), np.cos(u)
        return s * np.sqrt((b * c * s * np.cos(v)) ** 2 + (a * c * s * np.sin(v)) ** 2 + (a * b * k) ** 2)
    return integrate.dblquad(element, 0, 2 * np.pi, 0, np.pi, epsabs=1e-11)[0]


def on_cubic():
    """Points of y³ + y = x³ - 2x + sin(3x), which has exactly one y for each x."""
    xs = np.linspace(-1.9, 1.9, 39)
    return [[x, optimize.brentq(lambda y: y ** 3 + y - (x ** 3 - 2 * x + np.sin(3 * x)), -10, 10, xtol=1e-15)] for x in xs]


reference = {
    "chains2D": [chain(2, 1 + i % 4) for i in range(24)],
    "chains3D": [chain(3, 1 + i % 4) for i in range(24)],
    "conditions": [condition(2 + i % 2) for i in range(30)],
    "rayBoxes": [ray_box() for _ in range(60)],
    "raySegments": [ray_segment() for _ in range(60)],
    "lengths": {
        "sine": quad(lambda x: np.hypot(1, np.cos(x)), 0, 2 * np.pi),
        "ellipse": 4 * 3 * special.ellipe(1 - 4 / 9),
        "spiral": quad(lambda t: np.hypot(np.cos(t) - t * np.sin(t), np.sin(t) + t * np.cos(t)), 0, 6 * np.pi),
        "helix": 6 * np.pi * np.hypot(1, 0.2),
        # r² = cos(2φ)
        "lemniscate": special.gamma(0.25) ** 2 / np.sqrt(2 * np.pi),
    },
    "areas": {
        "waves": area(lambda x, y: np.cos(x) * np.cos(y), lambda x, y: -np.sin(x) * np.sin(y), (0, 3), (0, 2)),
        "ellipsoid": ellipsoid_area(1.5, 1, 0.75),
    },
    "cubic": on_cubic(),
}

path = Path(__file__).with_name("math-reference.json")
path.write_text(json.dumps(reference, separators=(",", ":")) + "\n", encoding="utf-8", newline="\n")
print(f"{path.name}: {path.stat().st_size / 1024:.0f} kB")
