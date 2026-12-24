"""Drawing functions for curves and surfaces.

A function is a Python function or a formula as text. It is calculated during the call, so it uses the
values that its variables have at that moment.
"""

import numpy as np

from . import _check, _host
from ._evaluate import Values
from ._formula import compile_formula

#: Cells along each side, and the largest number that is still quick enough
IMPLICIT_CELLS, IMPLICIT_MOST = 200, 1000
SURFACE_CELLS, SURFACE_MOST = 100, 500
IMPLICIT_3D_CELLS, IMPLICIT_3D_MOST = 50, 120


def plot(formula, x_min=None, x_max=None, color=None):
    """Draw the graph of a function y = f(x), in a frame in 2D.

    It has a gap at a pole, at a jump and where the function has no value.

    formula: A text such as 'x**2', or a function of Python such as lambda x: x**2.
    x_min: Where the graph starts.
    x_max: Where it ends.
    color: Such as '#00ff00', or '#00ff0080' for a transparent one.

    >>> plot('sin(x) + x/2', -5, 5)
    >>> plot(lambda x: np.exp(-x**2), -5, 5, color='#d6457f')
    """
    thing = {"type": "graph", "x": _check.span(x_min, x_max, "x", "plot"), "color": _check.colour(color)}
    _host.plot(thing, Values(_function(formula, "x", "plot"), 1, 1, "plot"))


def plot_parametric(x_func, y_func=None, z_func=None, t_min=None, t_max=None, color=None):
    """Draw the path of a point that moves with t.

    Two functions draw in a frame in 2D, and three in 3D. One function can also give all coordinates.

    x_func: The first coordinate, such as 'cos(t)', or a function that returns [x, y] or [x, y, z].
    y_func: The second coordinate.
    z_func: The third coordinate, in 3D.
    t_min: Where t starts.
    t_max: Where t ends.
    color: Such as '#00ff00', or '#00ff0080' for a transparent one.

    >>> plot_parametric('3*cos(t)', '2*sin(t)', 0, 2*np.pi)
    >>> plot_parametric(lambda t: [t*np.cos(t)/4, t*np.sin(t)/4], 0, 12, color='#d6457f')
    """
    name = "plot_parametric"
    given = [x_func, y_func, z_func, t_min, t_max]
    functions = []
    while len(functions) < 3 and (callable(given[0]) or isinstance(given[0], str)):
        functions.append(given.pop(0))
    if not functions:
        functions = [given.pop(0)]  # `_function` says what is wrong with it
    # What comes after one or two functions was given in the place of a later argument
    rest = [value for value in given if value is not None]
    if len(rest) == 3 and color is None:
        color = rest.pop()
    t_min, t_max = rest if len(rest) == 2 else (None, None)
    thing = {"type": "parametric", "t": _check.span(t_min, t_max, "t", name), "color": _check.colour(color)}

    parts = [_function(function, "t", name) for function in functions]
    if len(parts) == 1:
        size = _coordinates(parts[0], thing["t"], name)
        _host.plot({**thing, "dimension": size}, Values(parts[0], 1, size, name))
    else:
        together = Values(lambda t: [part(t) for part in parts], 1, len(parts), name)
        _host.plot({**thing, "dimension": len(parts)}, together)


def plot_implicit(equation, x_min=None, x_max=None, y_min=None, y_max=None, color=None, resolution=None):
    """Draw the curve f(x, y) = 0, in a frame in 2D.

    For x**2 + y**2 = 4 write 'x**2 + y**2 - 4'. A place where the function touches zero without a
    change of sign, such as in (x - y)**2, is not drawn, and the app says so when it finds one.

    equation: The left side f(x, y) as a text or a function of Python.
    x_min: Where x starts.
    x_max: Where x ends.
    y_min: Where y starts.
    y_max: Where y ends.
    color: Such as '#00ff00', or '#00ff0080' for a transparent one.
    resolution: Cells along each side, up to 1,000. Without it, 200.

    >>> plot_implicit('x**2 + y**2 - 4', -5, 5, -5, 5)
    """
    name = "plot_implicit"
    thing = {
        "type": "implicit",
        "x": _check.span(x_min, x_max, "x", name),
        "y": _check.span(y_min, y_max, "y", name),
        "cells": _check.resolution(resolution, IMPLICIT_CELLS, IMPLICIT_MOST, name),
        "color": _check.colour(color),
    }
    _host.plot(thing, Values(_function(equation, "xy", name), 2, 1, name))


def plot_surface(formula, x_min=None, x_max=None, y_min=None, y_max=None, color=None, resolution=None, grid=True):
    """Draw the surface z = f(x, y), in a frame in 3D.

    formula: A text such as 'x*y', or a function of Python such as lambda x, y: x*y.
    x_min: Where x starts.
    x_max: Where x ends.
    y_min: Where y starts.
    y_max: Where y ends.
    color: Such as '#00ff00'. Without it, the color shows the height.
    resolution: Cells along each side, up to 500. Without it, 100.
    grid: False leaves out the lines on the surface.

    >>> plot_surface('sin(x)*cos(y)', -5, 5, -5, 5)
    """
    name = "plot_surface"
    thing = {
        "type": "surface",
        "x": _check.span(x_min, x_max, "x", name),
        "y": _check.span(y_min, y_max, "y", name),
        "cells": _check.resolution(resolution, SURFACE_CELLS, SURFACE_MOST, name),
        "color": _check.colour(color, None),
        "grid": bool(grid),
    }
    _host.plot(thing, Values(_function(formula, "xy", name), 2, 1, name))


def plot_implicit_3d(
    formula, x_min=None, x_max=None, y_min=None, y_max=None, z_min=None, z_max=None, color=None, resolution=None, grid=True
):
    """Draw the surface f(x, y, z) = 0, in a frame in 3D.

    formula: The left side f(x, y, z) as a text or a function of Python.
    x_min: Where x starts.
    x_max: Where x ends.
    y_min: Where y starts.
    y_max: Where y ends.
    z_min: Where z starts.
    z_max: Where z ends.
    color: Such as '#00ff00'. Without it, the color shows the height.
    resolution: Cells along each side, up to 120. Without it, 50.
    grid: False leaves out the lines on the surface.

    >>> plot_implicit_3d('x**2 + y**2 + z**2 - 9', -4, 4, -4, 4, -4, 4)
    """
    name = "plot_implicit_3d"
    thing = {
        "type": "implicit3d",
        "x": _check.span(x_min, x_max, "x", name),
        "y": _check.span(y_min, y_max, "y", name),
        "z": _check.span(z_min, z_max, "z", name),
        "cells": _check.resolution(resolution, IMPLICIT_3D_CELLS, IMPLICIT_3D_MOST, name),
        "color": _check.colour(color, None),
        "grid": bool(grid),
    }
    _host.plot(thing, Values(_function(formula, "xyz", name), 3, 1, name))


def _function(formula, variables, name):
    if callable(formula):
        return formula
    if isinstance(formula, str):
        return compile_formula(formula, variables, _host.parameters())
    kind = type(formula).__name__
    raise TypeError(f"{name}() needs a function or a formula as text, for example 'x**2', not {kind}")


def _coordinates(function, span, name):
    """How many coordinates a function of t returns. It may have no value at some t."""
    problem = None
    for part in (0.5, 0.29, 0.83, 0.11, 0.97):
        try:
            with np.errstate(all="ignore"):
                result = function(np.float64(span[0] + part * (span[1] - span[0])))
        except (ArithmeticError, ValueError) as error:
            problem = error
            continue
        size = len(result) if hasattr(result, "__len__") else 1
        if size not in (2, 3):
            raise TypeError(f"{name}() with one function needs one that returns [x, y] or [x, y, z]")
        return size
    raise problem
