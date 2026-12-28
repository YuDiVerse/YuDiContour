"""Drawing functions for analytic geometry: lines, planes, circles, conics and quadrics.

They give the shapes that they draw, so that other functions can cut and measure them. A point is a list of numbers.
"""

import math
from itertools import combinations_with_replacement
from typing import NamedTuple

import numpy as np

from . import _bent, _check, _host
from ._check import positive
from ._evaluate import Values, function_of, values_at
from ._plot import IMPLICIT_3D_CELLS, IMPLICIT_3D_MOST
from ._shapes import (
    AMBER, BLUE, FARTHEST, GREEN, GREY, PINK, TINY, VIOLET, Drawing, across, faint, far, marked, needs, shape, text, tuple_text, unit,
    vector,
)  # fmt: skip

#: What rounding leaves of numbers that take each other away
ROUNDED = 1e-13
#: Any places, to see that a function is a polynomial of degree 2
OTHERS = np.array([[2.3, -1.7, 0.6], [-5.1, 3.9, 7.3], [0.37, 0.21, -0.83], [-11.3, -8.9, 4.7], [6.1, 0.43, -2.9]])


class Line(NamedTuple):
    """All points `point + t * direction`."""

    point: np.ndarray
    direction: np.ndarray


class Plane(NamedTuple):
    """All points p with `normal @ p == offset`."""

    normal: np.ndarray
    offset: float


class Circle(NamedTuple):
    """In space it lies in the plane at a right angle to `normal`, which is None in 2D."""

    center: np.ndarray
    radius: float
    normal: np.ndarray | None


class Conic(NamedTuple):
    """What `plot_conic` finds. What a curve does not have is None, or an empty list."""

    name: str
    center: np.ndarray | None
    #: From the center to the curve along both axes. For a hyperbola the first one reaches the curve
    axes: list
    foci: list
    eccentricity: float | None


class Quadric(NamedTuple):
    """What `plot_quadric` finds."""

    name: str
    center: np.ndarray | None
    #: The lengths along the axes of symmetry, for a surface with a center
    axes: list


def draw_segment(start, end, color=None):
    """Draw the straight line from one point to another. Gives its length.

    start: Two or three numbers.
    end: As many numbers.
    color: Such as '#00ff00'.

    >>> draw_segment([-2, 1], [3, 2])
    """
    name = "draw_segment"
    first = vector(start, f"{name}() start")
    second = vector(end, f"{name}() end", len(first))
    drawing = Drawing(f"Segment from {tuple_text(first)} to {tuple_text(second)}")
    drawing.segments([first], [second], _check.colour(color))
    return float(np.linalg.norm(second - first))


def draw_polygon(points, color=None, filled=True):
    """Draw a polygon through points in the plane. The last one is connected with the first one.

    points: Three or more points, each with two numbers.
    color: Such as '#00ff00'.
    filled: False draws only its sides.

    >>> draw_polygon([[0, 0], [3, 0], [1, 2]])
    """
    name = "draw_polygon"
    needs(2, name)
    corners = np.array([vector(one, f"{name}() point", 2) for one in points])
    if len(corners) < 3:
        raise ValueError(f"{name}() needs at least three points")
    colour = _check.colour(color)
    drawing = Drawing(f"Polygon with {len(corners)} corners")
    if filled:
        drawing.areas([corners], faint(colour))
    drawing.lines([np.vstack([corners, corners[:1]])], colour)
    return drawing.drawn()


def draw_line(point, direction, color=None, reach=None):
    """Draw the line through a point along a direction. Gives the line, for draw_intersection and others.

    point: Two or three numbers.
    direction: As many numbers.
    color: Such as '#00ff00'.
    reach: How far it goes to each side. Without it, it is endless in 2D, and 10 in 3D.

    >>> draw_line([0, 1], [2, 1])
    """
    name = "draw_line"
    through = vector(point, f"{name}() point")
    along = vector(direction, f"{name}() direction", len(through))
    if not along.any():
        raise ValueError(f"{name}() needs a direction that is not 0")
    drawing = Drawing(f"Line through {tuple_text(through)} along {tuple_text(along)}")
    drawing.line(through, along, _check.colour(color), None if reach is None else positive(reach, f"{name}() reach"))
    return Line(through, along)


def draw_plane(normal, offset=0, color=None, reach=5):
    """Draw a part of the plane normal · p = offset, in a frame in 3D. Gives the plane, for draw_intersection and others.

    For x + 2y - z = 3 write draw_plane([1, 2, -1], 3).

    normal: Three numbers, the direction at a right angle to the plane.
    offset: The right side of the equation.
    color: Such as '#00ff00'.
    reach: From the middle of the drawn square to its sides. The middle is the point nearest to the origin.

    >>> draw_plane([1, 2, 2], 3)
    """
    name = "draw_plane"
    needs(3, name)
    up = vector(normal, f"{name}() normal", 3)
    height = _check.number(offset, f"{name}() offset")
    if not up.any():
        raise ValueError(f"{name}() needs a normal that is not 0")
    plane = Plane(up, height)
    drawing = Drawing(f"Plane {_equation(up, height)}")
    drawing.plane(_foot(np.zeros(3), plane), up, _check.colour(color), positive(reach, f"{name}() reach"))
    return plane


def _circle_instead():
    return "A circle around the middle is plot('2', 0, 2*np.pi)." if _bent.system() == "polar" else ""


def draw_circle(center, radius, color=None, normal=None):
    """Draw a circle. Gives it, for draw_intersection.

    center: Two numbers, or three in a frame in 3D.
    radius: A number more than 0.
    color: Such as '#00ff00'.
    normal: In 3D the direction at a right angle to the circle. Without it, the z axis.

    >>> draw_circle([1, 1], 2)
    """
    shape("draw_circle", "the points at the same distance are not on this curve", _circle_instead())
    name = "draw_circle"
    middle = vector(center, f"{name}() center")
    size = positive(radius, f"{name}() radius")
    up = None
    if len(middle) == 3:
        up = np.array([0.0, 0.0, 1.0]) if normal is None else vector(normal, f"{name}() normal", 3)
        if not up.any():
            raise ValueError(f"{name}() needs a normal that is not 0")
    elif normal is not None:
        raise ValueError(f"{name}() needs a normal only for a center with three numbers")
    elif _host.dimension() == 3:
        middle, up = np.append(middle, 0), np.array([0.0, 0.0, 1.0])
    first, second = np.eye(2) if up is None else across(up)
    drawing = Drawing(f"Circle around {tuple_text(middle)} with the radius {text(size)}")
    _path(drawing, lambda t: _on(middle, (size * np.cos(t), first), (size * np.sin(t), second)), (0, 2 * math.pi), len(middle), _check.colour(color), name)
    return Circle(middle, size, up)


def plot_conic(equation, color=None, location=None):
    """Draw a curve with an equation of degree 2 in x and y, with its axes and foci, in a frame in 2D.

    Gives its name, center, axes, foci and eccentricity. An equation of degree 2 can also be two lines, one line, a
    point or nothing.

    equation: The left side f(x, y) of f(x, y) = 0, as a text or a function of Python.
    color: Such as '#00ff00'.
    location: Where to write the name: a point, or a corner such as 'top left'. Without it, the name is not written.

    >>> plot_conic('x**2/9 + y**2/4 - 1')
    """
    shape("plot_conic", "the equation has another shape")
    name = "plot_conic"
    needs(2, name)
    colour = _check.colour(color)
    form = _form(function_of(equation, "xy", name), 2, name)
    result, paths, lines, points = _conic(form)
    drawing = Drawing(result.name if result.name != "Nothing" else "An equation without a solution")
    if result.name == "Nothing":
        _host.note(name, "drew nothing, because no point solves the equation")
    # A parabola has only one axis of symmetry
    for direction in form.directions if result.axes else form.directions[1:] if result.foci else ():
        drawing.line(form.center, direction, faint(GREY, "80"))
    for start, along in lines:
        drawing.line(start, along, colour)
    for path, span in paths:
        _path(drawing, path, span, 2, colour, name, endless=result.name in ("Parabola", "Hyperbola"))
    if points:
        drawing.dots(points, colour)
    if result.foci:
        drawing.dots(result.foci, AMBER)
    if location is not None:
        drawing.note(result.name, location, name)
    return result


def plot_quadric(equation, x_min=None, x_max=None, y_min=None, y_max=None, z_min=None, z_max=None, color=None, location=None, resolution=None):
    """Draw a surface with an equation of degree 2 in x, y and z, in a frame in 3D. Gives its name, center and axes.

    An equation of degree 2 can also be two planes, one plane, a line, a point or nothing.

    equation: The left side f(x, y, z) of f(x, y, z) = 0, as a text or a function of Python.
    x_min: Where x starts.
    x_max: Where x ends.
    y_min: Where y starts.
    y_max: Where y ends.
    z_min: Where z starts.
    z_max: Where z ends.
    color: Such as '#00ff00'. Without it, the color shows the height.
    location: Where to write the name: a point, or a corner such as 'top left'. Without it, the name is not written.
    resolution: Cells along each side, up to 120. Without it, 50.

    >>> plot_quadric('x**2 + y**2 - z**2 - 1', -4, 4, -4, 4, -4, 4)
    """
    shape("plot_quadric", "the equation has another shape")
    name = "plot_quadric"
    needs(3, name)
    ends = ((x_min, x_max), (y_min, y_max), (z_min, z_max))
    spans = {letter: _check.span(*pair, letter, name) for letter, pair in zip("xyz", ends)}
    cells = _check.resolution(resolution, IMPLICIT_3D_CELLS, IMPLICIT_3D_MOST, name)
    function = function_of(equation, "xyz", name)
    form = _form(function, 3, name)
    result = _quadric(form)
    drawing = Drawing(result.name if result.name != "Nothing" else "An equation without a solution")
    colour = _check.colour(color, None)
    reach = max(end - start for start, end in spans.values()) / 2
    if result.name == "Nothing":
        _host.note(name, "drew nothing, because no point solves the equation")
    # The function touches zero there without a change of its sign, so no surface can be found between the points
    elif result.name == "Point":
        drawing.dots(form.center, colour or BLUE)
    elif result.name == "Line":
        drawing.line(form.center, form.directions[2], colour or BLUE, reach)
    elif result.name == "Plane, counted twice":
        drawing.plane(form.center, form.directions[0], colour or BLUE, reach)
    else:
        drawing.plot({"type": "implicit3d", **spans, "cells": cells, "color": colour, "grid": True}, Values(function, 3, 1, name), name)
    if location is not None:
        drawing.note(result.name, location, name)
    return result


def draw_intersection(a, b, color=None):
    """Draw what two shapes have in common. Gives a point, a line, a list of points, or None when they do not meet.

    a: A line, a plane or a circle, as draw_line, draw_plane and draw_circle give them. None stays None.
    b: Another one.
    color: Such as '#00ff00'.

    >>> draw_intersection(draw_line([0, 1], [2, 1]), draw_line([0, 4], [1, -1]))
    """
    name = "draw_intersection"
    if a is None or b is None:
        return None
    first, second = sorted((_shape(a, name), _shape(b, name)), key=lambda one: _ORDER.index(type(one)))
    if isinstance(first, np.ndarray):
        raise TypeError(f"{name}() needs lines, planes or circles, not a point")
    if len(first[0]) != len(second[0]):
        raise ValueError(f"{name}() needs two shapes with the same number of coordinates")
    found, reason = _meet(first, second, name)
    colour = _check.colour(color, AMBER)
    if reason:
        _host.note(name, reason)
    drawing = Drawing("Intersection: " + ("nothing" if found is None else _words(found)))
    if isinstance(found, Line):
        drawing.line(*found, colour)
    elif found is not None and not isinstance(found, (Plane, Circle)):
        drawing.dots(found, colour, 10.0)
    return found


def draw_distance(a, b, color=None):
    """Draw the shortest segment between two shapes. Gives its length, which is the distance.

    a: A point, a line or a plane. Lines and planes come from draw_line and draw_plane.
    b: Another one.
    color: Such as '#00ff00'.

    >>> draw_distance([3, -1], draw_line([0, 1], [2, 1]))
    """
    shape("draw_distance", "the shortest way is not this one")
    name = "draw_distance"
    first, second = sorted((_shape(a, name), _shape(b, name)), key=lambda one: _ORDER.index(type(one)))
    if isinstance(second, Circle):
        raise TypeError(f"{name}() needs points, lines or planes, not a circle")
    if len(_place_of(first)) != len(_place_of(second)):
        raise ValueError(f"{name}() needs two shapes with the same number of coordinates")
    start, end = _nearest(first, second)
    size = float(np.linalg.norm(end - start))
    colour = _check.colour(color, AMBER)
    drawing = Drawing(f"Distance {text(size)}")
    # So small that only rounding is left
    if size <= 1e-12 * max(1.0, np.abs([start, end]).max()):
        drawing.dots(start, colour)
        return 0.0
    drawing.segments([start], [end], colour)
    drawing.dots([start, end], colour, 6.0)
    return size


def draw_angle(a, b, at=None, color=None, size=1):
    """Draw the angle between two directions, lines or planes, with its degrees. Gives it in radians.

    Between two directions it goes up to 180 degrees. Between lines and planes it is the smaller one, up to 90.

    a: A direction with two or three numbers, or a line or a plane from draw_line and draw_plane.
    b: Another one.
    at: Where to draw the angle between two directions. Without it, at the origin.
    color: Such as '#00ff00'.
    size: The radius of the arc.

    >>> draw_angle([3, 0], [2, 2])
    """
    shape("draw_angle", "the angle is another one")
    name = "draw_angle"
    first, second = _shape(a, name), _shape(b, name)
    if isinstance(first, Circle) or isinstance(second, Circle):
        raise TypeError(f"{name}() needs directions, lines or planes, not a circle")
    if len(_place_of(first)) != len(_place_of(second)):
        raise ValueError(f"{name}() needs two things with the same number of coordinates")
    if isinstance(first, np.ndarray) != isinstance(second, np.ndarray):
        raise TypeError(f"{name}() needs two directions, or two lines or planes. For a line and a direction, use draw_line for both")
    one, other, corner = _legs(first, second, name)
    if at is not None:
        corner = vector(at, f"{name}() at", len(one))
    radius = positive(size, f"{name}() size")
    angle = _angle_between(one, other)
    colour = _check.colour(color, AMBER)
    drawing = Drawing(f"Angle {text(math.degrees(angle))}°")
    start = unit(one)
    side = unit(other - (other @ start) * start) if TINY < angle < math.pi - TINY else _any_side(start)
    if abs(angle - math.pi / 2) < 1e-9:
        length = 0.35 * radius
        drawing.lines([[corner + length * start, corner + length * (start + side), corner + length * side]], colour)
    elif angle > 0:
        turn = np.linspace(0, angle, max(3, math.ceil(math.degrees(angle)) + 1))
        arc = corner + radius * (np.cos(turn)[:, None] * start + np.sin(turn)[:, None] * side)
        if len(corner) == 2:
            drawing.areas([np.vstack([corner, arc])], faint(colour, "38"))
        drawing.lines([arc], colour)
    drawing.words(f"{text(math.degrees(angle))}°", corner + 1.45 * radius * (math.cos(angle / 2) * start + math.sin(angle / 2) * side), colour, side="center")
    return angle


# Shapes

#: A point comes before a line, so that a function for two kinds needs only one order
_ORDER = (np.ndarray, Line, Plane, Circle)


def _shape(value, name):
    if isinstance(value, (Line, Plane, Circle)):
        return value
    if isinstance(value, (Conic, Quadric)) or value is None:
        raise TypeError(f"{name}() needs a line, a plane or a point here, not {'None' if value is None else 'the result of ' + ('plot_conic' if isinstance(value, Conic) else 'plot_quadric')}")
    return vector(value, f"{name}() point")


def _place_of(shape):
    return shape if isinstance(shape, np.ndarray) else shape[0]


def _words(shape):
    if isinstance(shape, Line):
        return f"line through {tuple_text(shape.point)}"
    if isinstance(shape, Plane):
        return "the same plane"
    if isinstance(shape, Circle):
        return "the same circle"
    points = np.atleast_2d(shape)
    return " and ".join(f"point {tuple_text(point)}" for point in points)


def _equation(normal, offset):
    """Such as `x − 2y = 3`."""
    left = ""
    for value, letter in zip(normal, "xyz"):
        if value:
            sign = ("−" if value < 0 else "") if not left else " − " if value < 0 else " + "
            left += f"{sign}{'' if abs(value) == 1 else text(abs(value))}{letter}"
    return f"{left} = {text(offset)}"


def _foot(point, plane):
    """The point of a plane that is nearest to another point."""
    normal = unit(plane.normal)
    # The equation in the same units as the normal
    offset = plane.offset * (normal @ plane.normal) / (plane.normal @ plane.normal)
    return point + (offset - normal @ point) * normal


def _are_parallel(a, b):
    first, second = unit(a), unit(b)
    return np.linalg.norm(first - (first @ second) * second) <= TINY


def _angle_between(a, b):
    """Exact also near 0 and near half a turn, where the cosine is not."""
    first, second = unit(a), unit(b)
    return 2 * math.atan2(np.linalg.norm(first - second), np.linalg.norm(first + second))


def _any_side(direction):
    return np.array([-direction[1], direction[0]]) if len(direction) == 2 else across(direction)[0]


def _nearest(a, b):
    """Two points, one of each shape, with the shortest way between them. The kinds are in the order of `_ORDER`."""
    if isinstance(a, np.ndarray):
        if isinstance(b, np.ndarray):
            return a, b
        if isinstance(b, Line):
            along = unit(b.direction)
            return a, b.point + ((a - b.point) @ along) * along
        return a, _foot(a, b)
    if isinstance(a, Line) and isinstance(b, Line):
        first, second = unit(a.direction), unit(b.direction)
        if _are_parallel(first, second):
            return a.point, _nearest(a.point, b)[1]
        cosine, between = first @ second, b.point - a.point
        # The part of each direction that is at a right angle to the other one. 1 - cosine**2 would lose digits
        aside, beside = first - cosine * second, second - cosine * first
        return a.point + (between @ aside) / (aside @ aside) * first, b.point - (between @ beside) / (beside @ beside) * second
    if isinstance(a, Line):
        slope = unit(a.direction) @ unit(b.normal)
        if abs(slope) <= TINY:
            return a.point, _foot(a.point, b)
        point = _line_and_plane(a, b)
        return point, point
    if _are_parallel(a.normal, b.normal):
        start = _foot(np.zeros(3), a)
        return start, _foot(start, b)
    point = _planes(a, b).point
    return point, point


def _line_and_plane(line, plane):
    along, normal = unit(line.direction), unit(plane.normal)
    return line.point + ((_foot(np.zeros(3), plane) - line.point) @ normal) / (along @ normal) * along


def _planes(a, b):
    """The line that two planes share. Its point is the one nearest to the origin."""
    rows = np.stack([unit(a.normal), unit(b.normal)])
    offsets = [unit(plane.normal) @ _foot(np.zeros(3), plane) for plane in (a, b)]
    return Line(np.linalg.lstsq(rows, np.array(offsets), rcond=None)[0], np.cross(a.normal, b.normal))


def _is_near(a, b):
    """The same point, compared with how far away both are."""
    return np.linalg.norm(a - b) <= TINY * max(1.0, np.abs(a).max(), np.abs(b).max())


def _meet(a, b, name):
    """What two shapes share, and None or what the user should know. The kinds are in the order of `_ORDER`."""
    if isinstance(b, Circle):
        if not isinstance(a, (Line, Circle)) or len(b.center) == 3:
            raise TypeError(f"{name}() can cut a circle only with a line or a circle in 2D")
        return _on_circle(a, b)
    if isinstance(a, Line) and isinstance(b, Line):
        start, end = _nearest(a, b)
        if _are_parallel(a.direction, b.direction):
            return (a, "found the same line twice") if _is_near(start, end) else (None, "found nothing, because the lines are parallel")
        if len(start) == 3 and not _is_near(start, end):
            return None, "found nothing, because the lines pass each other in space"
        return (start + end) / 2, None
    if isinstance(a, Line):
        if abs(unit(a.direction) @ unit(b.normal)) > TINY:
            return _line_and_plane(a, b), None
        is_inside = _is_near(a.point, _foot(a.point, b))
        return (a, "found the whole line, because it lies in the plane") if is_inside else (None, "found nothing, because the line is parallel to the plane")
    if _are_parallel(a.normal, b.normal):
        start = _foot(np.zeros(3), a)
        return (a, "found the same plane twice") if _is_near(start, _foot(start, b)) else (None, "found nothing, because the planes are parallel")
    return _planes(a, b), None


def _on_circle(a, circle):
    """The points of a circle that are also on a line or on another circle."""
    center, radius, _ = circle
    if isinstance(a, Circle):
        between = center - a.center
        distance = np.linalg.norm(between)
        if distance <= TINY * max(radius, a.radius):
            return (circle, "found the same circle twice") if abs(radius - a.radius) <= TINY * radius else (None, "found nothing, because one circle is inside the other one")
        # Both points lie on a line at a right angle to the one between the centers
        part = (distance + (a.radius - radius) * (a.radius + radius) / distance) / 2
        foot, along = a.center + part * between / distance, np.array([-between[1], between[0]]) / distance
        away, size = abs(part), a.radius
    else:
        foot, along = _nearest(center, a)[1], unit(a.direction)
        away, size = np.linalg.norm(foot - center), radius
    if away > size * (1 + TINY):
        return None, "found nothing, because the two do not meet"
    # At a touching point rounding would make two points, very near to each other, or none
    if away >= size * (1 - TINY):
        return np.array([foot]), None
    half = math.sqrt((size - away) * (size + away))
    return np.array([foot - half * along, foot + half * along]), None


def _legs(a, b, name):
    """Two directions with the angle between two shapes, and the corner where it is drawn."""
    if isinstance(a, np.ndarray):
        if not (a.any() and b.any()):
            raise ValueError(f"{name}() needs directions that are not 0")
        return a, b, np.zeros(len(a))
    if isinstance(a, Plane) and isinstance(b, Line):
        a, b = b, a
    corner = _nearest(a, b)[0]
    if isinstance(b, Line):
        first, second = a.direction, b.direction
    elif isinstance(a, Line):
        # Between the line and its shadow on the plane
        first, normal = unit(a.direction), unit(b.normal)
        second = first - (first @ normal) * normal
        if np.linalg.norm(second) <= TINY:
            second = across(normal)[0]
    elif _are_parallel(a.normal, b.normal):
        first = second = across(a.normal)[0]
    else:
        # In each plane, at a right angle to the line that both share
        along = np.cross(unit(a.normal), unit(b.normal))
        first, second = np.cross(a.normal, along), np.cross(b.normal, along)
    return first, (second if unit(first) @ unit(second) >= 0 else -second), corner


# Curves and surfaces of degree 2


class _Form(NamedTuple):
    """An equation of degree 2, turned so that it is `Σ values[i]·uᵢ² + slope·w + rest = 0` around `center`.

    The numbers `uᵢ` go along `directions[i]`. Only the first `rank` values are not 0. The slope is 0, or it belongs
    to the direction after them.
    """

    values: np.ndarray
    directions: np.ndarray
    rank: int
    center: np.ndarray
    slope: float
    rest: float


def _form(function, size, name):
    """The form of an equation of degree 2, from the values of its function.

    Far from the curve the values are large, and what they have in common hides the curve. So the function is read
    again around the middle of the curve, with steps as long as the curve is large or far away.
    """
    given = Values(function, size, 1, name)
    found = _coefficients(given, size, name, np.zeros(size), 1.0)
    form = _reduced(*found)
    # What rounding of an equation such as x² - 200x + 10000 leaves of its parts
    lost = ROUNDED * max(abs(found[2]), *np.abs(form.values * (form.directions @ form.center) ** 2))
    for _ in range(3):
        reach = max(1.0, float(np.abs(form.center).max()))
        if form.rank and form.rest:
            reach = max(reach, math.sqrt(abs(form.rest) / np.abs(form.values).max()))
        if reach <= 3:
            break
        near = _reduced(*_coefficients(given, size, name, form.center, reach, lost))
        form = _Form(near.values / reach**2, near.directions, near.rank, form.center + reach * near.center, near.slope / reach, near.rest)
    if 0 < abs(form.rest) <= lost and form.rank:
        # Rounding, or a very small curve far away, as in (x - 1e5)² + y² - 1e-6? A small curve has the right values beside it
        off = math.sqrt(abs(form.rest) / np.abs(form.values).max()) * OTHERS[:, :size]
        places = form.center + off
        off = places - form.center
        expected = (off @ form.directions.T) ** 2 @ form.values + form.rest
        if not (np.abs(values_at(given, *places.T)[0] - expected) <= 1e-3 * abs(form.rest) * (1 + (OTHERS**2).sum(axis=1))).all():
            return form._replace(rest=0.0)
    return form


def _coefficients(given, size, name, center, reach, lost=0.0):
    """The symmetric matrix, the linear part and the constant of a polynomial of degree 2, from its values. Then what rounding can add to them.

    They belong to `u`, where the function gets `center + reach * u`.
    """
    corners = np.vstack([np.zeros(size), np.eye(size), -np.eye(size)])
    pairs = [(i, j) for i, j in combinations_with_replacement(range(size), 2) if i != j]
    mixed = np.array([np.eye(size)[i] + np.eye(size)[j] for i, j in pairs])
    others = OTHERS[:, :size]
    places = np.vstack([corners, mixed, others])
    values = values_at(given, *(center + reach * places).T)[0]
    problem = f"{name}() needs an equation of degree 2 in {'x and y' if size == 2 else 'x, y and z'}, such as '{'x**2 + 4*y**2 - 4' if size == 2 else 'x**2 + y**2 - z**2 - 1'}'"
    if not np.isfinite(values).all():
        raise ValueError(problem)
    constant, plus, minus = values[0], values[1 : size + 1], values[size + 1 : 2 * size + 1]
    linear, own = (plus - minus) / 2, (plus + minus) / 2 - constant
    square = np.diag(own)
    for (i, j), value in zip(pairs, values[2 * size + 1 :]):
        square[i, j] = square[j, i] = (value - plus[i] - plus[j] + constant) / 2
    most = np.abs(values[: 2 * size + 1 + len(pairs)]).max()
    if max(np.abs(square).max(), np.abs(linear).max()) <= 1e-9 * most and reach < 1e9 and lost == 0:
        # The constant hides everything else, as in x² + y² = 1e14
        square, linear, constant, noise = _coefficients(given, size, name, center, 1000 * reach)
        return square / 1e6, linear / 1000, constant, noise / 1e6
    largest = max(np.abs(square).max(), np.abs(linear).max(), abs(constant))
    # Differences of values leave rounding errors where a coefficient is 0
    noise = 32 * np.finfo(float).eps * most
    for part in (square, linear):
        part[np.abs(part) <= noise] = 0
    expected = np.einsum("ni,ij,nj->n", others, square, others) + others @ linear + constant
    allowed = 1e-9 * largest * (1 + (others**2).sum(axis=1)) + lost
    if (np.abs(expected - values[-len(others) :]) > allowed).any() or not (square.any() or linear.any()):
        raise ValueError(problem)
    return square, linear, float(constant), noise


def _reduced(square, linear, constant, noise):
    values, directions = np.linalg.eigh(square)
    directions = directions.T
    is_zero = np.abs(values) <= max(noise, ROUNDED * np.abs(values).max())
    order = np.argsort(is_zero, kind="stable")
    values, directions, rank = np.where(is_zero, 0, values)[order], directions[order], int((~is_zero).sum())
    # The axes of the frame, where the curve does not say which ones it has
    along = directions @ linear
    center = -(along[:rank] / (2 * values[:rank])) @ directions[:rank]
    parts = [constant, *(-(along[:rank] ** 2) / (4 * values[:rank]))]
    rest = sum(parts)
    if abs(rest) <= ROUNDED * max(map(abs, parts)):
        rest = 0.0
    free = along[rank:] @ directions[rank:]
    slope = float(np.linalg.norm(free))
    if rank == len(values) or slope <= max(noise, ROUNDED * max(np.linalg.norm(linear), np.abs(square).max())):
        return _Form(values, directions, rank, center, 0.0, rest)
    # The rest goes into the center: the vertex of a parabola
    forward = free / slope
    others = np.linalg.svd(np.vstack([directions[:rank], forward]))[2][rank + 1 :]
    return _Form(values, np.vstack([directions[:rank], forward, others]), rank, center - rest / slope * forward, slope, 0.0)


def _far(center):
    """On a logarithmic axis every power that there is can be seen."""
    return FARTHEST if _bent.system() == "logarithmic" else far(center)


def _conic(form):
    """The name and the numbers of a conic, its parts as functions of t with their ranges, its lines and its points."""
    values, (first, second), rank, center, slope, rest = form
    nothing = Conic("Nothing", None, [], [], None)

    if rank == 0:
        return Conic("Line", None, [], [], None), [], [(center, second)], []
    if rank == 1 and slope:
        # values[0]·u² + slope·w = 0
        focal = -slope / (4 * values[0])
        # As for a hyperbola, equal steps of t are larger ones far away
        path = lambda t: _on(center, (2 * focal * np.sinh(t), first), (focal * np.sinh(t) ** 2, second))
        most = math.asinh(_far(center) / abs(focal))
        return Conic("Parabola", None, [], [center + focal * second], 1.0), [(path, (-most, most))], [], []
    if rank == 1:
        ratio = -rest / values[0]
        if ratio < 0:
            return nothing, [], [], []
        if ratio == 0:
            return Conic("Line, counted twice", None, [], [], None), [], [(center, second)], []
        away = math.sqrt(ratio) * first
        return Conic("Two parallel lines", None, [], [], None), [], [(center + away, second), (center - away, second)], []

    ratios = -rest / values
    if values[0] * values[1] > 0:
        if rest == 0:
            return Conic("Point", center, [], [], None), [], [], [center]
        if ratios[0] < 0:
            return nothing, [], [], []
        # The longer axis first
        (long, short), (one, other) = (np.sqrt(ratios), (first, second)) if ratios[0] >= ratios[1] else (np.sqrt(ratios[::-1]), (second, first))
        path = lambda t: _on(center, (long * np.cos(t), one), (short * np.sin(t), other))
        away = math.sqrt((long - short) * (long + short))
        if long - short <= TINY * long:
            return Conic("Circle", center, [float(long), float(long)], [center], 0.0), [(path, (0, 2 * math.pi))], [], []
        return Conic("Ellipse", center, [float(long), float(short)], [center - away * one, center + away * one], float(away / long)), [(path, (0, 2 * math.pi))], [], []

    if rest == 0:
        steep = math.sqrt(-values[0] / values[1])
        return Conic("Two lines that cross", center, [], [], None), [], [(center, first + sign * steep * second) for sign in (1, -1)], []
    (reach, width), (one, other) = (np.sqrt(np.abs(ratios)), (first, second)) if ratios[0] > 0 else (np.sqrt(np.abs(ratios[::-1])), (second, first))
    # To where it is as far away as the end of an endless line
    most = math.asinh(_far(center) / min(reach, width))
    branch = lambda sign: (lambda t: _on(center, (sign * reach * np.cosh(t), one), (width * np.sinh(t), other)), (-most, most))
    away = math.hypot(reach, width)
    return Conic("Hyperbola", center, [float(reach), float(width)], [center - away * one, center + away * one], float(away / reach)), [branch(1), branch(-1)], [], []


def _quadric(form):
    values, _, rank, center, slope, rest = form
    own = values[:rank]
    # As many positive as possible, because an equation can be multiplied by -1
    positives = int((own > 0).sum())
    if 2 * positives < rank or (2 * positives == rank and rest > 0):
        own, rest, positives = -own, -rest, rank - positives
    named = lambda name, center=None, axes=(): Quadric(name, center, list(axes))
    if rank == 0:
        return named("Plane")
    if slope:
        if rank == 1:
            return named("Parabolic cylinder")
        return named("Hyperbolic paraboloid") if positives == 1 else named("Circular paraboloid" if _is_even(own) else "Elliptic paraboloid")
    axes = [float(size) for size in np.sqrt(np.abs(rest / own))]
    if rank == 1:
        return named("Nothing" if rest > 0 else "Plane, counted twice" if rest == 0 else "Two parallel planes")
    if rank == 2:
        if positives == 2:
            return named("Nothing" if rest > 0 else "Line" if rest == 0 else "Circular cylinder" if _is_even(own) else "Elliptic cylinder")
        return named("Two planes that cross" if rest == 0 else "Hyperbolic cylinder")
    if positives == 3:
        if rest >= 0:
            return named("Nothing") if rest > 0 else named("Point", center)
        return named("Sphere" if _is_even(own) else "Ellipsoid", center, sorted(axes, reverse=True))
    if rest == 0:
        return named("Cone", center)
    return named("Hyperboloid of one sheet" if rest < 0 else "Hyperboloid of two sheets", center, axes)


def _is_even(values):
    return np.ptp(values) <= TINY * np.abs(values).max()


def _on(start, *parts):
    """The coordinates of `start + Σ amount·direction`, where the amounts can be arrays."""
    return [start[axis] + sum(amount * direction[axis] for amount, direction in parts) for axis in range(len(start))]


def _path(drawing, function, span, size, colour, name, endless=False):
    thing = {"type": "parametric", "t": [float(end) for end in span], "dimension": size, "color": colour, **marked(endless)}
    drawing.plot(thing, Values(function, 1, size, name), name)
