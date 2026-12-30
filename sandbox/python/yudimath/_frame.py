"""What an animation can do with the frame itself: move its space, bend its axes, and look at it from somewhere else.

`space`, `view` and `camera` are names that the code has without an import. The other side is `sandbox/animate.ts`.
"""

import ast

import numpy as np

from . import _bent, _check, _shapes
from ._animate import Change, _drawn, _host, _in_space
from ._check import positive

#: 2 or 3, as the frame whose code runs
_dimension = 2


def start(dimension):
    global _dimension
    _dimension = dimension
    space._matrix = np.eye(3)


class _Later(Change):
    """A change that depends on what was played before it."""

    def __init__(self, order):
        self._order = order

    @property
    def _about(self):
        return self._order()


class Space:
    """The space of the frame. Everything in it moves along: its grid, its base vectors and what was drawn."""

    def __init__(self):
        #: Where the base vectors are after the last play()
        self._matrix = np.eye(3)

    def to(self, matrix, straight=False):
        """Move the base vectors to the columns of a matrix, and everything in the frame with them.

        A turn is a turn all the way. Without a turn every point goes straight, so eigenvectors stay on their lines.
        The numbers count from the base vectors as they were at the start.
        What is drawn later lies on the new axes. A light grid stays where the space was.

        matrix: A 2x2 matrix, or a 3x3 matrix in 3D. Its first column is the new place of (1, 0).
        straight: True moves every point on a straight line, also when the matrix turns. Half a turn then collapses.

        >>> draw([2, 1])
        ... play(space.to([[0, -1], [1, 0]]), time=2)
        """
        return self._move(_square(matrix, "space.to"), straight)

    def apply(self, matrix, straight=False):
        """Do what a matrix does with the space as it is now.

        So two of them after each other are the product of their matrices, with the first one on the right.

        matrix: A 2x2 matrix, or a 3x3 matrix in 3D.
        straight: True moves every point on a straight line.

        >>> draw([2, 1])
        ... play(space.apply([[1, 1], [0, 1]]))
        ... play(space.apply([[0, -1], [1, 0]]))
        """
        values = _square(matrix, "space.apply")
        return self._move(lambda: values @ self._matrix, straight)

    def reset(self):
        """Move the base vectors back to where they were at the start.

        >>> draw([2, 1])
        ... play(space.to([[2, 0], [0, 1]]))
        ... play(space.reset())
        """
        return self._move(np.eye(3), False)

    def _move(self, target, straight):
        def order():
            matrix = target() if callable(target) else target
            if not np.abs(matrix).max() <= 1e12:
                raise ValueError("The base vectors of the space would be too long")
            turn = None if straight else _turn_between(self._matrix, matrix)
            self._matrix = matrix
            return {"do": "space", "basis": matrix.T.tolist(), "turn": turn}

        return _Later(order)

    def keep(self, *drawn):
        """Leave something where it is while the space moves. Say it before the space moves.

        So one can compare a vector with the place where a matrix brings it.

        drawn: What drawing functions gave, such as v = draw([2, 1]).

        >>> v = draw([2, 1])
        ... space.keep(v)
        ... play(space.to([[2, 1], [0, 1]]))
        """
        for one in drawn:
            _host({"do": "keep", "what": _drawn(one, "space.keep")._what()})

    def bend(self):
        """Bend straight axes to the coordinates of the frame, such as polar ones, and everything on them.

        The axes are straight until then. This is for a frame with other coordinates, which you choose in its properties.

        >>> plot('2', 0, 2*np.pi)
        ... play(space.bend(), time=3)
        """
        return self._bend(1, "space.bend")

    def straighten(self):
        """Straighten the axes of a frame with other coordinates, so that each coordinate has an axis of its own.

        >>> plot('2', 0, 2*np.pi)
        ... play(space.straighten(), time=3)
        """
        return self._bend(0, "space.straighten")

    def _bend(self, to, function):
        if _bent.system() is None:
            raise ValueError(f"{function}() needs a frame with other coordinates, such as polar ones. You can choose them in its properties")
        return Change({"do": "bend", "to": to})


class View:
    """What a frame in 2D shows. One can still look around while it moves."""

    def to(self, point, zoom=1):
        """Move the view, so that a point comes to the middle.

        point: What comes to the middle, with two numbers.
        zoom: How much nearer it goes. 2 is twice as near as now, and 0.5 half as near.

        >>> draw([2, 1])
        ... play(view.to([2, 1], zoom=3), time=2)
        """
        _flat("view.to")
        return Change({"do": "look", "name": "view", "to": _check.point(point, "view.to() point")[:2], "zoom": positive(zoom, "view.to() zoom")})

    def zoom(self, factor):
        """Go nearer to the middle, or away from it.

        factor: How much nearer it goes. 2 is twice as near as now, and 0.5 half as near.

        >>> draw([2, 1])
        ... play(view.zoom(2))
        """
        _flat("view.zoom")
        return Change({"do": "look", "name": "view", "zoom": positive(factor, "view.zoom() factor")})

    def reset(self):
        """Go back to what the frame showed at the start.

        >>> draw([2, 1])
        ... play(view.zoom(2))
        ... play(view.reset())
        """
        _flat("view.reset")
        return Change({"do": "look", "name": "view", "isReset": True})


class Camera:
    """The camera of a frame in 3D. One can still turn the picture while it moves."""

    def to(self, point, zoom=1):
        """Look at another point in a frame in 3D. The camera moves along and looks in the same direction.

        point: What comes to the middle, with three numbers.
        zoom: How much nearer it goes. 2 is twice as near as now, and 0.5 half as near.

        >>> draw([2, 1, 1])
        ... play(camera.to([2, 1, 1], zoom=2), time=2)
        """
        _deep("camera.to")
        return Change({"do": "look", "name": "camera", "to": _in_space(point, "camera.to() point"), "zoom": positive(zoom, "camera.to() zoom")})

    def turn(self, angle, tilt=0):
        """Go around what is in the middle, in a frame in 3D.

        angle: In radians, to the right around the axis that points up. A whole turn is 2*np.pi.
        tilt: How much higher the camera goes, in radians. It stops above the middle.

        >>> draw([2, 1, 1])
        ... play(camera.turn(np.pi/2), time=3)
        """
        _deep("camera.turn")
        angles = {"turn": _check.number(angle, "camera.turn() angle"), "tilt": _check.number(tilt, "camera.turn() tilt")}
        return Change({"do": "look", "name": "camera", **angles})

    def zoom(self, factor):
        """Go nearer to the middle or away from it, in a frame in 3D.

        factor: How much nearer it goes. 2 is twice as near as now, and 0.5 half as near.

        >>> draw([2, 1, 1])
        ... play(camera.zoom(2))
        """
        _deep("camera.zoom")
        return Change({"do": "look", "name": "camera", "zoom": positive(factor, "camera.zoom() factor")})

    def reset(self):
        """Go back to where the camera was at the start, in a frame in 3D.

        >>> draw([2, 1, 1])
        ... play(camera.turn(1))
        ... play(camera.reset())
        """
        _deep("camera.reset")
        return Change({"do": "look", "name": "camera", "isReset": True})


space, view, camera = Space(), View(), Camera()
#: The names that code has for them
NAMES = {"space": space, "view": view, "camera": camera}


def _flat(function):
    if _dimension == 3:
        raise ValueError(f"{function}() is for a frame in 2D. In 3D there is a camera, such as camera.to([1, 2, 0], zoom=2)")


def _deep(function):
    if _dimension == 2:
        raise ValueError(f"{function}() needs a frame in 3D. In 2D there is a view, such as view.to([1, 2], zoom=2)")


def _square(matrix, function):
    """With three columns, also in 2D."""
    values = _shapes.square_matrix(matrix, function)
    whole = np.eye(3)
    whole[: len(values), : len(values)] = values
    return whole


def _turn_between(before, after):
    """How much of the way is a turn. None when nothing says that, or when it is none.

    A matrix whose eigenvalues are real stretches along its eigenvectors, which must stay where they are. Only two negative
    ones are half a turn, because on a straight way the space would collapse.
    """
    if abs(np.linalg.det(before)) <= 1e-12 * np.linalg.norm(before) ** 3:
        return None
    way = after @ np.linalg.inv(before)
    values = np.linalg.eigvals(way)
    if np.all(np.abs(values.imag) <= 1e-6 * np.abs(values)) and np.count_nonzero(values.real < 0) < 2:
        return None
    axis, angle = _shapes.turn_in(way[:2, :2] if _dimension == 2 else way)
    # Rounding is no turn
    return None if abs(angle) < 1e-9 else {"angle": angle, "axis": [float(value) for value in axis]}


# Nothing hides the three names from somebody who uses them


def check_names(tree):
    """Says which line of the code takes one of the three names away from code that uses it.

    Code that never uses them can give their names to whatever it likes.
    """
    uses = {}
    for node in ast.walk(tree):
        if isinstance(node, ast.Attribute) and isinstance(node.value, ast.Name) and node.value.id in NAMES and hasattr(NAMES[node.value.id], node.attr):
            name = node.value.id
            uses[name] = max(uses.get(name, (0, "")), (node.lineno, node.attr))
    for name, line in _given(tree.body):
        last, method = uses.get(name, (0, ""))
        if line <= last:
            raise NameTaken(f"This line gives the name {name} to something else, so {name}.{method}() below it could not work. Choose another name here", line)


class NameTaken(ValueError):
    def __init__(self, text, line):
        super().__init__(text)
        self.line = line


def _given(nodes):
    """The names that the code gives outside of its functions, with their lines."""
    for node in nodes:
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
            yield node.name, node.lineno
            continue
        if isinstance(node, (ast.Lambda, ast.ListComp, ast.SetComp, ast.DictComp, ast.GeneratorExp)):
            continue
        if isinstance(node, ast.Name) and isinstance(node.ctx, ast.Store):
            yield node.id, node.lineno
        elif isinstance(node, ast.alias):
            yield (node.asname or node.name).split(".")[0], node.lineno
        elif isinstance(node, (ast.ExceptHandler, ast.MatchAs, ast.MatchStar)) and node.name:
            yield node.name, node.lineno
        yield from _given(ast.iter_child_nodes(node))

