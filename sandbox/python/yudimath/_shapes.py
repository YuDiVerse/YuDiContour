"""What the teaching functions draw with. All objects of one call belong together, and the app lists them as one."""

import math

import _yudimath_host
import numpy as np

from . import _bent, _check, _host
from ._animate import Drawn
from ._check import one_of

BLUE, RED, GREEN, AMBER, VIOLET, PINK, GREY = "#3b82f6", "#ef4444", "#22c55e", "#f59e0b", "#8b5cf6", "#ec4899", "#8a93a6"

#: Two directions are parallel, and a number is zero, when they are this near compared with the others
TINY = 1e-9
#: How far an endless line goes at least in 2D, and how far one goes in 3D
FAR, NEAR = 1e5, 10.0
#: It goes this many times farther than what is seen or what it belongs to. So its end is never seen, and its middle stays exact
FARTHER = 1e4
#: The largest coordinate. See `LIMITS.coordinate`
FARTHEST = 1e12
#: Large triangles cannot be sorted among small ones, so a flat piece in space has this many cells across
CELLS = 12
#: The longest text that says what a call drew. See `LIMITS.aboutLength`
LONGEST_ABOUT = 200
CORNERS = ("top left", "top right", "bottom left", "bottom right")


def far(*values):
    """How far something without an end goes, when it belongs to these numbers."""
    largest = max(_host.seen(), *(float(np.abs(value).max()) for value in values)) if values else _host.seen()
    return min(FARTHEST, max(FAR, FARTHER * largest))


def text(value):
    """A number as people write it."""
    return f"{value + 0.0:.4g}".replace("-", "−")


def tuple_text(values):
    return f"({', '.join(map(text, values))})"


def latex_number(value):
    if value == int(value) and abs(value) < 1e6:
        return str(int(value))
    if abs(value) >= 1e6 or abs(value) < 0.001:
        digits, exponent = f"{value:.2e}".split("e")
        return rf"{digits} \cdot 10^{{{int(exponent)}}}"
    return f"{value:.3f}".rstrip("0").rstrip(".")


def faint(colour, strength="50"):
    """More transparent, when it is not transparent already."""
    return colour + strength if len(colour) == 7 else colour


def place_of(location, function):
    """A corner of the frame, or a point. The text begins there."""
    if isinstance(location, str):
        return {"corner": one_of(location, CORNERS, f"{function}() location", "or a point such as [2, 1]")}
    return {"position": _check.point(location, f"{function}() location"), "side": "below right"}


def needs(dimension, name):
    if _host.dimension() != dimension:
        raise ValueError(f"{name}() needs a frame in {dimension}D")


def shape(name, why, instead=""):
    """For something whose lengths or right angles are its meaning. Bent axes have others, so it is only drawn when the user wants that."""
    if _bent.system() is None:
        return
    if not _bent.bends_shapes():
        raise ValueError(
            f"{name}() is not drawn in {_bent.meaning()}, because {why}. {instead + ' ' if instead else ''}"
            "To see its numbers there anyway, switch on “Bend shapes too” in the coordinates of the frame"
        )
    _host.note(name, f"is bent with the coordinates. In the picture {why}")


def sums_numbers(name):
    """For an area or a volume that is counted in the numbers of the coordinates."""
    if _bent.system() is not None:
        _host.note(name, "counts in the numbers of the coordinates. The picture has another size, because its cells do not have the same size")


def vector(value, name, size=None):
    """Two or three numbers as an array. A frame in 2D has no place for three."""
    result = np.array(_check.point(value, name))
    if size is not None and len(result) != size:
        raise ValueError(f"{name} must have {'two' if size == 2 else 'three'} numbers, not {len(result)}")
    if len(result) > _host.dimension():
        raise ValueError(f"{name} has three numbers, and this frame is in 2D")
    return result


def square_matrix(value, function):
    values = _check.matrix(value, function)
    if values.shape not in ((2, 2), (3, 3)):
        raise ValueError(f"{function}() needs a 2x2 or 3x3 matrix, but the shape is {values.shape}")
    if len(values) > _host.dimension():
        raise ValueError(f"{function}() of a 3x3 matrix needs a frame in 3D")
    return values


def unit(direction):
    # The largest number first, because the square of a very small one is 0
    largest = np.abs(direction).max()
    if largest == 0:
        return np.zeros(len(direction))
    scaled = direction / largest
    return scaled / np.linalg.norm(scaled)


def across(direction):
    """Two directions of length 1 that are at right angles to this one and to each other."""
    along = unit(direction)
    first = unit(np.cross(along, np.eye(3)[np.argmin(np.abs(along))]))
    return first, np.cross(along, first)


def marked(is_endless):
    """Something endless does not count for a view that shows everything."""
    return {"endless": True} if is_endless else {}


class Drawing:
    """The objects of one call. `about` says what they show, for the list of objects and for screen readers."""

    def __init__(self, about, function=None):
        self.about = {"about": about[:LONGEST_ABOUT]}
        self.function = function
        self.first = _yudimath_host.count()

    def drawn(self):
        """All of it, for the code that calls the function."""
        return Drawn(self.first, _yudimath_host.count())

    def add(self, thing, **arrays):
        _host.add({**thing, **self.about}, self.function, **arrays)

    def arrow(self, end, colour, start=None):
        begin = np.zeros(len(end)) if start is None else np.asarray(start, dtype=float)
        self.add({"type": "vector", "start": begin.tolist(), "end": np.asarray(end, dtype=float).tolist(), "color": colour})

    def arrows(self, starts, ends, colour):
        if len(starts) > 0:
            self.add({"type": "arrows", "dimension": starts.shape[1], "color": colour}, points=np.hstack([starts, ends]).ravel())

    def lines(self, parts, colour):
        """Lines through the points of each part."""
        parts = [np.asarray(part, dtype=float) for part in parts if len(part) > 0]
        if parts:
            ends = np.cumsum([len(part) for part in parts]).astype(np.uint32)
            self.add(
                {"type": "curve", "source": "drawn", "dimension": parts[0].shape[1], "color": colour},
                points=np.concatenate(parts).ravel(),
                ends=ends,
            )

    def segments(self, starts, ends, colour, endless=False):
        starts, ends = np.asarray(starts, dtype=float), np.asarray(ends, dtype=float)
        if len(starts) > 0:
            self.add(
                {"type": "curve", "source": "drawn", "dimension": starts.shape[1], "color": colour, **marked(endless)},
                points=np.hstack([starts, ends]).ravel(),
                ends=np.arange(2, 2 * len(starts) + 1, 2, dtype=np.uint32),
            )

    def dots(self, points, colour, size=8.0):
        values = np.atleast_2d(np.asarray(points, dtype=float))
        if values.size:
            self.add({"type": "points", "dimension": values.shape[1], "size": size, "color": colour}, points=values.ravel())

    def areas(self, polygons, colour, endless=False):
        """Filled polygons, each with a list of corners in the plane. In 3D the first corner must see all of its polygon."""
        polygons = [np.asarray(corners, dtype=float) for corners in polygons if len(corners) > 2]
        if polygons and _host.dimension() == 3:
            triangles = []
            first = 0
            for corners in polygons:
                along = first + np.arange(1, len(corners) - 1)
                triangles.append(np.stack([np.full(len(along), first), along, along + 1], axis=1))
                first += len(corners)
            positions = np.insert(np.concatenate(polygons), 2, 0, axis=1)
            self.surface(positions, np.tile([0.0, 0.0, 1.0], (first, 1)), np.concatenate(triangles), colour)
        elif polygons:
            ends = np.cumsum([len(corners) for corners in polygons]).astype(np.uint32)
            self.add({"type": "area", "color": colour, **marked(endless)}, points=np.concatenate(polygons).ravel(), ends=ends)

    def band(self, axis, low, high, colour):
        """Everything between two values of x (axis 0) or y (axis 1)."""
        # The app ends it where the user does not see it any more
        end = far(low, high) if _bent.system() is None else math.inf
        corners = np.array([[low, -end], [high, -end], [high, end], [low, end]])
        self.areas([corners if axis == 0 else corners[:, ::-1]], colour, endless=True)

    def everything(self, colour):
        """All of the plane."""
        end = far() if _bent.system() is None else math.inf
        self.band(0, -end, end, colour)

    def surface(self, positions, normals, triangles, colour):
        self.add(
            {"type": "mesh", "source": "drawn", "grid": False, "color": colour},
            positions=np.asarray(positions, dtype=float).ravel(),
            normals=np.asarray(normals, dtype=float).ravel(),
            triangles=np.asarray(triangles, dtype=np.uint32).ravel(),
        )

    def patch(self, corner, first, second, colour):
        """The parallelogram of two vectors from a corner."""
        if len(corner) == 2:
            return self.areas([[corner, corner + first, corner + first + second, corner + second]], colour)
        steps = np.linspace(0, 1, CELLS + 1)
        rows, columns = np.meshgrid(steps, steps, indexing="ij")
        positions = corner + columns.reshape(-1, 1) * first + rows.reshape(-1, 1) * second
        at = (np.arange(CELLS)[:, None] * (CELLS + 1) + np.arange(CELLS)).ravel()
        above = at + CELLS + 1
        triangles = np.stack([at, at + 1, above + 1, at, above + 1, above], axis=1)
        self.surface(positions, np.tile(unit(np.cross(first, second)), (len(positions), 1)), triangles, colour)

    def line(self, point, direction, colour, reach=None):
        """An endless line, or in 3D a long one."""
        endless = reach is None and _host.dimension() == 2
        size = far(point) if endless else NEAR if reach is None else reach
        along = size * unit(np.asarray(direction, dtype=float))
        self.segments([point - along], [point + along], colour, endless)

    def plane(self, point, normal, colour, reach):
        """A square piece of a plane around a point."""
        first, second = (2 * reach * side for side in across(normal))
        corner = point - (first + second) / 2
        self.patch(corner, first, second, faint(colour))
        self.lines([[corner, corner + first, corner + first + second, corner + second, corner]], colour)

    def formula(self, latex, position, colour=None, **look):
        """Without a `side` in its look, the app looks for one where the formula covers nothing."""
        self._write({"type": "formula", "formula": latex}, position, colour, look)

    def words(self, words, position, colour=None, **look):
        self._write({"type": "text", "text": words}, position, colour, look)

    def _write(self, thing, position, colour, look):
        self.add({**thing, "position": np.asarray(position, dtype=float).tolist(), **({} if colour is None else {"color": colour}), **look})

    def note(self, words, location, function):
        """What a call found, where its author wants it: at a point or in a corner."""
        place = place_of(location, function)
        # In a corner it stands on what is drawn there
        self.add({"type": "text", "text": words, **place, **({"background": True} if "corner" in place else {})})

    def plot(self, thing, values, call):
        """Samples a function for the view, again after each zoom. `call` is the name of the function for messages."""
        _host.plot({**thing, **self.about, "call": call}, values)


def turn_in(values):
    """The turn in what a matrix does, as an axis and an angle. The rest is a symmetric stretch."""
    if len(values) == 2:
        (a, b), (c, d) = values
        along, up = a + d, c - b
        # Half a turn goes against the clock
        angle = math.atan2(up + 0.0, along) if math.hypot(along, up) > 1e-12 * np.linalg.norm(values) else 0.0
        return np.array([0.0, 0.0, 1.0]), angle

    left, sizes, right = np.linalg.svd(values)
    sign = 1.0 if np.linalg.det(left) * np.linalg.det(right) > 0 else -1.0
    zero = sizes <= 1e-12 * sizes[0] if sizes[0] > 0 else np.ones(3, dtype=bool)
    if zero.any():
        # Where the matrix is 0 every turn is right, so this takes the smallest one
        count = int(zero.sum())
        first, _, second = np.linalg.svd(right[-count:] @ left[:, -count:])
        flip = np.ones(count)
        flip[-1] = np.sign(sign * np.linalg.det(first) * np.linalg.det(second))
        inner = np.eye(3)
        inner[-count:, -count:] = second.T @ np.diag(flip) @ first.T
        rotation = left @ inner @ right
    else:
        rotation = left @ right
        if sign < 0:
            # A mirror along one of the axes with the smallest stretch, the one that leaves the smallest turn
            weakest = right[sizes <= sizes[-1] * (1 + 1e-9)]
            inside = weakest @ rotation @ weakest.T
            axis = np.linalg.eigh(inside + inside.T)[1][:, 0] @ weakest
            mirror = np.eye(3) - 2 * np.outer(axis, axis)
            rotation = rotation @ mirror
    return _axis_and_angle(rotation)


def _axis_and_angle(rotation):
    """Through a quaternion, which is exact also near half a turn."""
    r = rotation
    # Four times the products of its numbers (w, x, y, z). The largest row has no small divisor
    products = np.array([
        [1 + r[0, 0] + r[1, 1] + r[2, 2], r[2, 1] - r[1, 2], r[0, 2] - r[2, 0], r[1, 0] - r[0, 1]],
        [r[2, 1] - r[1, 2], 1 + r[0, 0] - r[1, 1] - r[2, 2], r[1, 0] + r[0, 1], r[0, 2] + r[2, 0]],
        [r[0, 2] - r[2, 0], r[1, 0] + r[0, 1], 1 - r[0, 0] + r[1, 1] - r[2, 2], r[2, 1] + r[1, 2]],
        [r[1, 0] - r[0, 1], r[0, 2] + r[2, 0], r[2, 1] + r[1, 2], 1 - r[0, 0] - r[1, 1] + r[2, 2]],
    ])  # fmt: skip
    row = products[np.argmax(np.diag(products))]
    w, *axis = row / np.linalg.norm(row) * (1 if row[0] >= 0 else -1)
    size = np.linalg.norm(axis)
    return (np.array(axis) / size if size > 0 else np.array([0.0, 0.0, 1.0])), 2 * math.atan2(size, w)
