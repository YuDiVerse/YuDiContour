"""Drawing functions for calculus: derivatives, integrals, limits, series, fields and differential equations.

A formula is a text such as 'x**2' or a function of Python, as for plot().
"""

import math
from typing import NamedTuple

import numpy as np

from . import _bent, _check, _host, _series
from ._check import positive, whole
from ._evaluate import Values, function_of, values_at
from ._numbers import between, integral, slope_at, slopes, solve
from ._plot import IMPLICIT_CELLS, IMPLICIT_MOST
from ._shapes import AMBER, BLUE, GREEN, GREY, RED, TINY, Drawing, faint, needs, shape, sums_numbers, text, tuple_text

KINDS = ("left", "right", "midpoint", "trapezoid")
#: Points of the border of an area
BORDER = 2000


class Sum(NamedTuple):
    """What `plot_riemann` gives."""

    value: float
    #: The sum minus the integral, or nan when the integral is not known
    error: float


def plot_tangent(formula, at, color=None):
    """Draw the line that touches the graph of a function at one place. Gives its slope, which is the derivative.

    Where the function has a corner, a jump or no value, there is no such line. The app then says why, and the slope is nan.

    formula: A text such as 'x**2', or a function of Python.
    at: The place on the x axis.
    color: Such as '#00ff00'.

    >>> plot_tangent('x**2/4', 2)
    """
    name = "plot_tangent"
    needs(2, name)
    values = Values(function_of(formula, "x", name), 1, 1, name)
    place = _check.number(at, f"{name}() at")
    slope, problem = slope_at(values, place)
    height = values_at(values, np.array([place]))[0, 0]
    colour = _check.colour(color, AMBER)
    drawing = Drawing(f"Tangent at x = {text(place)}, " + ("which does not exist" if problem else f"with the slope {text(slope)}"), name)
    if problem:
        _host.note(name, f"found no tangent at x = {text(place)}: {problem}")
    else:
        drawing.line(np.array([place, height]), np.array([1, slope]), colour)
    if math.isfinite(height):
        drawing.dots([place, height], colour)
    return slope


def plot_derivative(formula, x_min=None, x_max=None, color=None):
    """Draw the graph of the derivative of a function: its height is the slope of the function.

    formula: A text such as 'x**2', or a function of Python.
    x_min: Where the graph starts.
    x_max: Where it ends.
    color: Such as '#00ff00'.

    >>> plot_derivative('sin(x)', -5, 5)
    """
    name = "plot_derivative"
    values = Values(function_of(formula, "x", name), 1, 1, name)
    # Calls the function once, so that an error in it is shown as it is
    span = _check.span(x_min, x_max, "x", name)
    values_at(values, np.linspace(*span, 5))
    drawing = Drawing(f"Derivative of {_name_of(formula)}", name)
    derivative = Values(_keeping_numbers(values), 1, 1, name)
    drawing.plot({"type": "graph", "x": span, "color": _check.colour(color, AMBER)}, derivative, name)
    return drawing.drawn()


def plot_riemann(formula, x_min=None, x_max=None, count=8, kind="left", color=None, location=None):
    """Draw a sum of areas that comes near an integral. Gives the sum and its error.

    An area below the axis is red and counts as negative. The error is the sum minus the integral.

    formula: A text such as 'x**2', or a function of Python.
    x_min: Where the integral starts.
    x_max: Where it ends.
    count: How many areas, up to 1,000.
    kind: The height of a rectangle is the value at its 'left' or 'right' side or in the middle, with 'midpoint'. 'trapezoid' takes both sides.
    color: Such as '#00ff00'.
    location: Where to write the sum and the error: a point, or a corner such as 'top left'. Without it, they are not written.

    >>> plot_riemann('x**2/4', 0, 4, 8, 'midpoint', location=[1, 4])
    """
    name = "plot_riemann"
    needs(2, name)
    start, end = _check.span(x_min, x_max, "x", name)
    parts = whole(count, f"{name}() count", 1, 1000)
    if kind not in KINDS:
        raise ValueError(f"{name}() kind must be 'left', 'right', 'midpoint' or 'trapezoid', not {str(kind)[:40]!r}")
    values = Values(function_of(formula, "x", name), 1, 1, name)
    edges = np.linspace(start, end, parts + 1)
    if kind == "midpoint":
        left = right = values_at(values, _middles(start, end, parts))[0]
    else:
        heights = values_at(values, edges)[0]
        left = heights[1:] if kind == "right" else heights[:-1]
        right = heights[:-1] if kind == "left" else heights[1:]
    total = float((end - start) / parts * ((left + right) / 2).sum())
    exact = integral(lambda places: values_at(values, places)[0], start, end) if math.isfinite(total) else None
    if not math.isfinite(total):
        total = math.nan
        _host.note(name, "has no sum, because the function has no value at one of the places")
    elif exact is None:
        _host.note(name, "cannot find the integral, so the error is not known")
    error = math.nan if exact is None else total - exact

    sums_numbers(name)
    drawing = Drawing(f"{kind.capitalize()} sum of {parts} areas: {text(total)}, error {text(error)}", name)
    colour = _check.colour(color, BLUE)
    above, below, outlines = [], [], []
    for x, after, low, high in zip(edges[:-1], edges[1:], left, right):
        if not (math.isfinite(low) and math.isfinite(high)):
            continue
        corners = [[x, 0], [x, low], [after, high], [after, 0]]
        outlines.append([*corners, corners[0]])
        if low * high >= 0:
            (above if low + high >= 0 else below).append(corners)
        else:
            # A trapezoid that crosses the axis is two triangles
            zero = [x + (after - x) * low / (low - high), 0]
            for triangle, height in (([corners[0], corners[1], zero], low), ([zero, corners[2], corners[3]], high)):
                (above if height > 0 else below).append(triangle)
    drawing.areas(above, faint(colour))
    drawing.areas(below, faint(RED))
    drawing.lines(outlines, faint(colour, "a0"))
    if location is not None:
        drawing.note(f"sum {_text_of(total)}\nerror {_text_of(error)}", location, name)
    return Sum(total, error)


def fill_between(formula, other, x_min=None, x_max=None, color=None):
    """Fill the area between the graphs of two functions. Gives its size, which is never negative.

    formula: A text such as 'x**2', or a function of Python.
    other: The other function, or a number for a horizontal line.
    x_min: Where the area starts.
    x_max: Where it ends.
    color: Such as '#00ff00'.

    >>> fill_between('4 - x**2/4', 'x/2', -4, 3)
    """
    name = "fill_between"
    needs(2, name)
    span = _check.span(x_min, x_max, "x", name)
    first = Values(function_of(formula, "x", name), 1, 1, name)
    height = None if callable(other) or isinstance(other, str) else _check.number(other, f"{name}() other")
    second = Values((lambda x: height) if height is not None else function_of(other, "x", name), 1, 1, name)
    x = _bent.steps(span, BORDER + 1, "x", name)
    upper, lower = values_at(first, x)[0], values_at(second, x)[0]
    size = integral(lambda places: np.abs(values_at(first, places)[0] - values_at(second, places)[0]), *span)
    if size is None:
        _host.note(name, "cannot find the size of this area")
    # Many fill an area only to show it, so this is no warning
    counted = "" if _bent.system() is None else " in the numbers of the coordinates"
    drawing = Drawing("Area between two graphs" + ("" if size is None else f", size {text(size)}{counted}"), name)
    drawing.areas(_strips(x, upper, lower), faint(_check.colour(color, BLUE), "60"))
    return math.nan if size is None else size


def plot_limit(formula, at, limit, epsilon=0.5, color=None):
    """Draw the band around a limit, and how near x must be so that the graph stays in it. Gives this distance, delta.

    The band goes from limit - epsilon to limit + epsilon. Delta is measured at many points, and it is 0 when none was
    found. Then the number is not the limit, or the graph changes too fast to measure it. The value at the place itself
    does not count, and neither do places where the function has no value.

    formula: A text such as 'sin(x)/x', or a function of Python.
    at: The place that x goes to.
    limit: The number that the function should go to.
    epsilon: The largest distance from the limit that is allowed.
    color: Such as '#00ff00'.

    >>> plot_limit('sin(x)/x', 0, 1, 0.2)
    """
    name = "plot_limit"
    needs(2, name)
    values = Values(function_of(formula, "x", name), 1, 1, name)
    place, height = _check.number(at, f"{name}() at"), _check.number(limit, f"{name}() limit")
    allowed = positive(epsilon, f"{name}() epsilon")
    result = _delta(lambda places: values_at(values, places)[0] - height, place, allowed)
    colour = _check.colour(color, GREEN)
    drawing = Drawing(f"Limit {text(height)} at x = {text(place)} with epsilon {text(allowed)}: delta {text(result) if result else 'does not exist'}", name)
    drawing.band(1, height - allowed, height + allowed, faint(colour, "28"))
    drawing.line(np.array([place, height]), np.array([1.0, 0.0]), faint(colour, "90"))
    if result > 0:
        drawing.band(0, place - result, place + result, faint(AMBER, "38"))
    else:
        _host.note(name, f"found no delta: beside x = {text(place)} the function leaves the band around {text(height)}")
    drawing.dots([place, height], colour)
    return result


def plot_taylor(formula, at, degree, x_min=None, x_max=None, radius=None, color=None):
    """Draw the Taylor polynomial of a function. Gives its coefficients, from the constant up, for powers of x - at.

    The coefficients are exact up to rounding. The function must be made of functions of NumPy, such as np.sin.

    formula: A text such as 'sin(x)', or a function of Python.
    at: The place where the polynomial and the function agree.
    degree: The highest power, up to 40.
    x_min: Where the graph starts.
    x_max: Where it ends.
    radius: The radius of convergence, when you know it. It is drawn as a band, and it is not calculated.
    color: Such as '#00ff00'.

    >>> plot_taylor('1/(1 + x**2)', 0, 8, -3, 3, radius=1)
    """
    name = "plot_taylor"
    needs(2, name)
    function = function_of(formula, "x", name)
    place = _check.number(at, f"{name}() at")
    power = whole(degree, f"{name}() degree", 0, 40)
    span = _check.span(x_min, x_max, "x", name)
    # Calls the function, so that an error in it is shown as it is
    values_at(Values(function, 1, 1, name), np.array([place]))
    try:
        parts = _series.taylor(function, place, power)
    except _series.Unknown as problem:
        raise ValueError(f"{name}() cannot find the derivatives at x = {text(place)}, because of {problem}. Use functions of NumPy, such as np.sin") from None
    if not np.isfinite(parts).all():
        raise ValueError(f"{name}() needs a function that has a value and all derivatives at x = {text(place)}")
    drawing = Drawing(f"Taylor polynomial of degree {power} of {_name_of(formula)} at x = {text(place)}", name)
    if radius is not None:
        size = positive(radius, f"{name}() radius")
        drawing.band(0, place - size, place + size, faint(GREEN, "28"))
    colour = _check.colour(color, AMBER)
    polynomial = Values(lambda x: np.polyval(parts[::-1], x - place), 1, 1, name)
    drawing.plot({"type": "graph", "x": span, "color": colour}, polynomial, name)
    drawing.dots([place, parts[0]], colour)
    return parts


def plot_levels(formula, x_min=None, x_max=None, y_min=None, y_max=None, levels=10, color=None, resolution=None):
    """Draw the curves on which a function of x and y has the same value, in a frame in 2D. Gives these values.

    Without a color, low values are blue and high ones amber.

    formula: A text such as 'x*y', or a function of Python such as lambda x, y: x*y.
    x_min: Where x starts.
    x_max: Where x ends.
    y_min: Where y starts.
    y_max: Where y ends.
    levels: About how many curves, up to 40, at round values. Or a list of the values.
    color: Such as '#00ff00'.
    resolution: Cells along each side, up to 1,000. Without it, 200.

    >>> plot_levels('x**2/4 + y**2', -5, 5, -5, 5)
    """
    name = "plot_levels"
    needs(2, name)
    x, y = _check.span(x_min, x_max, "x", name), _check.span(y_min, y_max, "y", name)
    cells = _check.resolution(resolution, IMPLICIT_CELLS, IMPLICIT_MOST, name)
    values = Values(function_of(formula, "xy", name), 2, 1, name)
    if np.ndim(levels) == 0:
        chosen = _round_levels(_on_grid(values, x, y, 60), whole(levels, f"{name}() levels", 1, 40))
        if len(chosen) == 0:
            _host.note(name, "drew nothing, because the function has the same value everywhere or no value")
    else:
        chosen = sorted({_check.number(level, f"{name}() level") for level in levels})
        if len(chosen) > 100:
            raise ValueError(f"{name}() can draw up to 100 levels, not {len(chosen)}")
    drawing = Drawing(f"{len(chosen)} level curves of {_name_of(formula)}")
    colours = [_check.colour(color, _mixed(BLUE, AMBER, index / max(1, len(chosen) - 1))) for index in range(len(chosen))]
    curves = [{"value": level, "color": colour} for level, colour in zip(chosen, colours)]
    if curves:
        drawing.plot({"type": "implicit", "x": x, "y": y, "cells": cells, "levels": curves}, values, name)
    return list(chosen)


def plot_gradient(formula, at, color=None):
    """Draw the gradient of a function of x and y as an arrow. Gives the gradient.

    It points to where the function grows fastest, its length is the slope in that direction, and it is at a right
    angle to the level curve through the point.

    formula: A text such as 'x*y', or a function of Python such as lambda x, y: x*y.
    at: The point, with two numbers.
    color: Such as '#00ff00'.

    >>> plot_gradient('x**2/4 + y**2', [2, 1])
    """
    shape("plot_gradient", "a right angle is not one")
    name = "plot_gradient"
    place, _, gradient, problem = _gradient_at(formula, at, name)
    colour = _check.colour(color, AMBER)
    drawing = Drawing(f"Gradient {tuple_text(gradient)} at {tuple_text(place)}" if problem is None else f"No gradient at {tuple_text(place)}")
    if problem is None:
        drawing.arrow(place + gradient, colour, place)
    drawing.dots(place, colour)
    return gradient


def plot_tangent_plane(formula, at, color=None, reach=2):
    """Draw the plane that touches the surface z = f(x, y) at one point, in a frame in 3D. Gives its two slopes.

    formula: A text such as 'x*y', or a function of Python such as lambda x, y: x*y.
    at: The point in the plane of x and y, with two numbers.
    color: Such as '#00ff00'.
    reach: How far the plane goes from the point along x and y.

    >>> plot_tangent_plane('4 - (x**2 + y**2)/4', [1, 1])
    """
    name = "plot_tangent_plane"
    needs(3, name)
    place, height, gradient, problem = _gradient_at(formula, at, name)
    far = positive(reach, f"{name}() reach")
    colour = _check.colour(color, AMBER)
    drawing = Drawing(f"Tangent plane at {tuple_text(place)}" + (f" with the slopes {tuple_text(gradient)}" if problem is None else ", which does not exist"), name)
    if problem is None:
        first, second = np.array([2 * far, 0, 2 * far * gradient[0]]), np.array([0, 2 * far, 2 * far * gradient[1]])
        corner = np.array([*place, height]) - (first + second) / 2
        drawing.patch(corner, first, second, faint(colour, "90"))
        drawing.lines([[corner, corner + first, corner + first + second, corner + second, corner]], colour)
    if math.isfinite(height):
        drawing.dots([*place, height], colour)
    return gradient


def plot_field(formulas, x_min=None, x_max=None, y_min=None, y_max=None, count=None, color=None, same_length=False, z=None):
    """Draw a vector field: an arrow at many points. Gives the factor between an arrow and its vector.

    All arrows are made smaller or larger by this factor, so that the longest one is as long as one step between them.

    formulas: A list with a text for each coordinate, such as ['-y', 'x'], or a function that returns such a list.
    x_min: Where x starts.
    x_max: Where x ends.
    y_min: Where y starts.
    y_max: Where y ends.
    count: Arrows along each side, up to 60, or 14 in 3D. Without it, 20, or 7 in 3D.
    color: Such as '#00ff00'.
    same_length: True gives all arrows the same length. They show only the direction, and the factor is nan.
    z: The range of z, such as [-3, 3], for a field with three coordinates in a frame in 3D.

    >>> plot_field(['-y', 'x'], -5, 5, -5, 5)
    """
    name = "plot_field"
    size = 2 if z is None else 3
    needs(size, name)
    spans = [_check.span(x_min, x_max, "x", name), _check.span(y_min, y_max, "y", name)]
    if size == 3:
        if not hasattr(z, "__len__") or len(z) != 2:
            raise TypeError(f"{name}() z must be a list with two numbers, such as [-3, 3]")
        spans.append(_check.span(*z, "z", name))
    letters = "xyz"[:size]
    if callable(formulas):
        function = formulas
    else:
        if isinstance(formulas, str) or not hasattr(formulas, "__len__") or len(formulas) != size:
            raise TypeError(f"{name}() needs a list with {size} formulas here, such as {['-y', 'x', '1'][:size]}")
        parts = [_constant_or_function(part, letters, name) for part in formulas]
        function = lambda *place: [part(*place) for part in parts]
    most, usual = (60, 20) if size == 2 else (14, 7)
    along = usual if count is None else whole(count, f"{name}() count", 2, most)
    places = _grid([np.linspace(*span, along) for span in spans])
    vectors = values_at(Values(function, size, size, name), *places.T).T
    known = np.isfinite(vectors).all(axis=1)
    places, vectors = places[known], vectors[known]
    lengths = np.linalg.norm(vectors, axis=1)
    # An arrow of this length does not reach the next one in any direction
    step = min((end - start) / (along - 1) for start, end in spans)
    longest = lengths.max(initial=0.0)
    factor = 0.0 if longest == 0 else 0.9 * step / longest
    if same_length:
        vectors, factor = vectors / np.where(lengths > 0, lengths, 1)[:, None] * 0.8 * step, math.nan
    else:
        vectors = vectors * factor
    drawing = Drawing(f"Vector field of {_name_of(formulas)}" + ("" if same_length else f", arrows {text(factor)} times as long as the vectors"))
    if len(places) == 0:
        _host.note(name, "drew nothing, because the field has no value in this range")
    # Where the vector is 0 the arrow is a dot
    drawing.arrows(places, places + vectors, _check.colour(color))
    return factor


def plot_slopes(formula, x_min=None, x_max=None, y_min=None, y_max=None, count=20, color=None):
    """Draw the slopes of the differential equation y' = f(x, y): each solution goes along the short lines.

    formula: The slope as a text such as 'x - y', or a function of Python such as lambda x, y: x - y.
    x_min: Where x starts.
    x_max: Where x ends.
    y_min: Where y starts.
    y_max: Where y ends.
    count: Lines along each side, up to 80.
    color: Such as '#00ff00'.

    >>> plot_slopes('x - y', -5, 5, -5, 5)
    """
    name = "plot_slopes"
    needs(2, name)
    spans = [_check.span(x_min, x_max, "x", name), _check.span(y_min, y_max, "y", name)]
    along = whole(count, f"{name}() count", 2, 80)
    lines = [_bent.steps(span, along, letter, name) for span, letter in zip(spans, "xy")]
    places = _grid(lines)
    slope = values_at(Values(function_of(formula, "xy", name), 2, 1, name), *places.T)[0]
    cell = _grid([np.gradient(line) for line in lines])[~np.isnan(slope)]
    places, slope = places[~np.isnan(slope)], slope[~np.isnan(slope)]
    # An endless slope is a vertical line
    is_flat = np.isfinite(slope)
    direction = np.stack([np.where(is_flat, 1.0, 0.0), np.where(is_flat, slope, 1.0)], axis=1)
    # The same length in cells, so that the lines do not touch when the steps along x and y differ
    half = 0.38 * direction / np.hypot(*(direction / cell).T)[:, None]
    if len(places) == 0:
        _host.note(name, "drew nothing, because the function has no value in this range")
    drawing = Drawing(f"Slopes of y′ = {_name_of(formula)}", name)
    drawing.segments(places - half, places + half, _check.colour(color, GREY))
    return drawing.drawn()


def plot_solution(formula, start, x_min=None, x_max=None, color=None):
    """Draw the solution of the differential equation y' = f(x, y) through a point. Gives y at x_max.

    The solution can end earlier, where it grows without end or where the slope has no value. The app then says so,
    and the result is nan.

    formula: The slope as a text such as 'x - y', or a function of Python such as lambda x, y: x - y.
    start: The point, with two numbers. Its x must be in the range.
    x_min: Where the curve starts.
    x_max: Where it ends.
    color: Such as '#00ff00'.

    >>> plot_solution('x - y', [0, 2], -2, 5)
    """
    name = "plot_solution"
    needs(2, name)
    low, high = _check.span(x_min, x_max, "x", name)
    # The point has the order of the coordinates, and the solution goes over its first variable
    begin = _pair(start, f"{name}() start")[:: -1 if _bent.is_turned(name) else 1]
    if not low <= begin[0] <= high:
        raise ValueError(f"{name}() start must have an x from {text(low)} to {text(high)}, not {text(begin[0])}")
    function = function_of(formula, "xy", name)
    # Says what is wrong with the function, once
    values_at(Values(function, 2, 1, name), *begin[:, None])

    def slope(x, y):
        try:
            return float(function(np.float64(x), np.float64(y)))
        except (ArithmeticError, ValueError):
            return math.nan

    with np.errstate(all="ignore"):
        (back, is_back_long), (on, is_on_long) = (solve(slope, *begin, end) for end in (low, high))
    for found, end, is_long in ((back, low, is_back_long), (on, high, is_on_long)):
        x, y, _ = found[:, -1]
        if x == end:
            continue
        reason = "the slope changes so quickly that it needs too many steps. Use a shorter range" if is_long else "it gets too large there" if abs(y) > 1e7 * max(1.0, abs(begin[1])) else "the slope has no value there or grows without end"
        _host.note(name, f"drew the solution only to x = {text(x)}, because {reason}")
    drawing = Drawing(f"Solution of y′ = {_name_of(formula)} through {tuple_text(begin)}", name)
    colour = _check.colour(color, AMBER)
    curve = [np.stack(between(*found), axis=1) for found in (back[:, ::-1], on)]
    drawing.lines([np.concatenate([curve[0], curve[1][1:]])], colour)
    drawing.dots(begin, colour)
    return float(on[1, -1]) if on[0, -1] == high else math.nan


def plot_columns(formula, x_min=None, x_max=None, y_min=None, y_max=None, count=8, color=None):
    """Draw the columns that come near a double integral, in a frame in 3D. Gives the sum of their volumes.

    The height of each one is the value in the middle of its base. A column below the plane is red and counts as negative.

    formula: A text such as 'x*y', or a function of Python such as lambda x, y: x*y.
    x_min: Where x starts.
    x_max: Where x ends.
    y_min: Where y starts.
    y_max: Where y ends.
    count: Columns along each side, up to 60.
    color: Such as '#00ff00'.

    >>> plot_columns('4 - (x**2 + y**2)/4', -2, 2, -2, 2)
    """
    name = "plot_columns"
    needs(3, name)
    spans = [_check.span(x_min, x_max, "x", name), _check.span(y_min, y_max, "y", name)]
    along = whole(count, f"{name}() count", 1, 60)
    size = np.array([(end - start) / along for start, end in spans])
    lines = [np.linspace(*span, along + 1) for span in spans]
    corners = _grid([line[:-1] for line in lines])
    middles = _grid([_middles(*span, along) for span in spans])
    heights = values_at(Values(function_of(formula, "xy", name), 2, 1, name), *middles.T)[0]
    known = np.isfinite(heights)
    total = float(size.prod() * heights.sum()) if known.all() else math.nan
    if not known.all():
        _host.note(name, "has no sum, because the function has no value at one of the places")
    sums_numbers(name)
    drawing = Drawing(f"{along} × {along} columns: volume {text(total)}", name)
    for is_part, colour in ((known & (heights >= 0), _check.colour(color, BLUE)), (known & (heights < 0), RED)):
        if (is_part & (heights != 0)).any():
            drawing.surface(*_block(np.where(is_part, heights, 0).reshape(along, along), lines), colour)
        if is_part.any():
            drawing.lines(_tops(corners[is_part], size, heights[is_part]), GREY)
    return total


def _name_of(formula):
    """The formula for a text. A function of Python has only its name."""
    if isinstance(formula, str):
        return formula[:60]
    if callable(formula):
        name = getattr(formula, "__name__", "")
        return "a function" if name in ("", "<lambda>") else name
    return f"({', '.join(str(part)[:30] for part in formula)})"


def _text_of(value):
    return "not known" if math.isnan(value) else text(value)


def _pair(value, name):
    result = np.array(_check.point(value, name))
    if len(result) != 2:
        raise ValueError(f"{name} must have two numbers, not {len(result)}")
    return result


def _grid(axes):
    return np.stack(np.meshgrid(*axes, indexing="ij"), axis=-1).reshape(-1, len(axes))


def _middles(start, end, count):
    """The middles of equal parts. 0 is exactly 0 when it is one of them, so a pole there is found."""
    return start + (end - start) * (2 * np.arange(count) + 1) / (2 * count)


def _constant_or_function(part, letters, name):
    if callable(part) or isinstance(part, str):
        return function_of(part, letters, name)
    value = _check.number(part, f"{name}() formula")
    return lambda *_: value


def _keeping_numbers(values):
    """The derivative as a function of x. For one number as well as for an array."""
    def derivative(x):
        return slopes(values, [np.atleast_1d(x)]).reshape(np.shape(x))
    return derivative


def _gradient_at(formula, at, name):
    """The point, the value there, the gradient, and None or why there is no gradient."""
    values = Values(function_of(formula, "xy", name), 2, 1, name)
    place = _pair(at, f"{name}() at")
    height = float(values_at(values, *place[:, None])[0, 0])
    parts = []
    problem = None
    # Along x and y, and between them. In a plane those are sums of the first two
    directions = ((1, 0), (0, 1), (1, 1), (1, -1), (2, 1))
    for direction in directions:
        def along(t, direction=direction):
            return values.function(*(start + step * t for start, step in zip(place, direction)))
        slope, reason = slope_at(Values(along, 1, 1, name), 0.0)
        parts.append(slope)
        problem = problem or reason
    parts, others = parts[:2], parts[2:]
    if problem is None and any(abs(np.dot(parts, one) - other) > 1e-5 * max(1.0, *map(abs, parts)) for one, other in zip(directions[2:], others)):
        problem = "no plane touches the surface there"
    if problem:
        _host.note(name, f"found no gradient at {tuple_text(place)}: {problem}")
    return place, height, np.array(parts), problem


def _strips(x, upper, lower):
    """The area between two graphs as polygons. It ends where one of them has no value, and is split where they cross."""
    known = np.isfinite(upper) & np.isfinite(lower)
    polygons = []
    start = 0
    for index in range(len(x) + 1):
        if index < len(x) and known[index]:
            continue
        if index - start > 1:
            polygons.extend(_split(x[start:index], upper[start:index], lower[start:index]))
        start = index + 1
    return polygons


def _split(x, upper, lower):
    gap = upper - lower
    crossed = np.flatnonzero(gap[:-1] * gap[1:] < 0)
    part = gap[crossed] / (gap[crossed] - gap[crossed + 1])
    at = x[crossed] + part * (x[crossed + 1] - x[crossed])
    height = upper[crossed] + part * (upper[crossed + 1] - upper[crossed])
    x, upper, lower = np.insert(x, crossed + 1, at), np.insert(upper, crossed + 1, height), np.insert(lower, crossed + 1, height)
    ends = [0, *(crossed + 1 + np.arange(len(crossed))), len(x) - 1]
    polygons = []
    for first, last in zip(ends[:-1], ends[1:]):
        there, back = slice(first, last + 1), slice(last, first - 1 if first > 0 else None, -1)
        polygons.append(np.stack([np.append(x[there], x[back]), np.append(upper[there], lower[back])], axis=1))
    return polygons


def _delta(error, place, allowed):
    """How far from a place all errors are smaller than allowed, or 0. Without a value there is no error."""
    scale = max(1.0, abs(place))
    sides = np.array([[-1.0], [1.0]])

    def is_inside(distances):
        errors = error((place + sides * distances).ravel()).reshape(2, -1)
        return ~(np.abs(errors) >= allowed).any(axis=0) & ~np.isnan(errors).all(axis=0)

    # 500 for each factor of 10. In a formula such as (1 - cos(x))/x**2 rounding spoils the first ones, so they count
    # only when the band is so narrow that nothing else is in it
    for exponent in (-8, -15):
        distances = scale * np.logspace(exponent, exponent + 9, 4501)
        # Nearer than this the place itself is rounded
        distances = distances[distances >= 64 * np.spacing(abs(place))]
        inside = is_inside(distances)
        first = next((start for start in (2000, 1500, 1000, 500) if inside[start - 500 : start + 1].all()), None)
        if first is not None:
            break
    else:
        return 0.0
    outside = np.flatnonzero(~inside[first:])
    if len(outside) == 0:
        return float(distances[-1])
    good, bad = distances[first + outside[0] - 1], distances[first + outside[0]]
    for _ in range(50):
        middle = (good + bad) / 2
        good, bad = (middle, bad) if is_inside(np.array([middle]))[0] else (good, middle)
    return float(good)


def _on_grid(values, x, y, cells):
    places = _grid([np.linspace(*x, cells + 1), np.linspace(*y, cells + 1)])
    return values_at(values, *places.T)[0]


def _round_levels(heights, count):
    """About so many round values between the lowest and the highest one. A pole would take them all, so it counts little."""
    heights = heights[np.isfinite(heights)]
    if len(heights) == 0:
        return []
    low, high = np.percentile(heights, [1, 99])
    if not high - low > TINY * max(abs(low), abs(high)):
        return []
    rough = (high - low) / count
    power = 10.0 ** math.floor(math.log10(rough))
    # The round number that is nearest as a factor
    steps = sorted((factor * power for factor in (0.1, 0.2, 0.25, 0.5, 1, 2, 2.5, 5, 10)), key=lambda one: abs(math.log(one / rough)))
    for step in steps:
        found = range(math.ceil(low / step), math.floor(high / step) + 1)
        # A large step can have all its round values outside
        if found:
            return [float(f"{index * step:.12g}") for index in found]
    return []


def _mixed(first, second, part):
    channels = [(int(first[at : at + 2], 16), int(second[at : at + 2], 16)) for at in (1, 3, 5)]
    return "#" + "".join(f"{round(low + part * (high - low)):02x}" for low, high in channels)


def _block(heights, lines):
    """Columns side by side on the plane z = 0, or below it. Between two of them there is a wall only where one is higher.

    heights: A row for each step of x. Where it is 0 there is no column.
    lines: Where the columns start and end, along x and along y.
    """
    (left, back), (right, front) = np.meshgrid(*(line[:-1] for line in lines), indexing="ij"), np.meshgrid(*(line[1:] for line in lines), indexing="ij")
    up = np.sign(heights.sum())
    sides, looks = [], []
    for level, look in ((heights, up), (np.zeros_like(heights), -up)):
        sides.append(np.stack([left, back, level, right, back, level, right, front, level, left, front, level], axis=-1)[heights != 0])
        looks.append(np.tile([0, 0, look], (len(sides[-1]), 1)))
    for axis in (0, 1):
        # Outside of the block the height is 0
        around = np.pad(heights, [(1, 1) if one == axis else (0, 0) for one in (0, 1)])
        before, after = (around[:-1], around[1:]) if axis == 0 else (around[:, :-1], around[:, 1:])
        places = np.meshgrid(*(line if one == axis else line[:-1] for one, line in enumerate(lines)), indexing="ij")
        ends = np.meshgrid(*(line if one == axis else line[1:] for one, line in enumerate(lines)), indexing="ij")
        corners = np.stack([*places, before, *ends, before, *ends, after, *places, after], axis=-1)
        sides.append(corners[before != after])
        look = np.zeros((len(sides[-1]), 3))
        look[:, axis] = np.sign(np.abs(before) - np.abs(after))[before != after]
        looks.append(look)
    positions = np.concatenate(sides).reshape(-1, 4, 3)
    normals = np.concatenate(looks)
    # Seen from the outside, the corners go around against the clock
    turned = (np.cross(positions[:, 1] - positions[:, 0], positions[:, 2] - positions[:, 1]) * normals).sum(axis=1) < 0
    positions[turned] = positions[turned, ::-1]
    first = 4 * np.arange(len(positions))[:, None]
    return positions.reshape(-1, 3), np.repeat(normals, 4, axis=0), first + np.array([0, 1, 2, 0, 2, 3])


def _tops(corners, size, heights):
    """The borders of the tops, so that columns of the same height can be told apart."""
    around = np.array([[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]) * size
    return [np.column_stack([corner + around, np.full(5, height)]) for corner, height in zip(corners, heights)]
