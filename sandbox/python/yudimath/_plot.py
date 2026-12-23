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
    """Plot ``y = f(x)``, for example ``plot('x**2', -5, 5)`` or ``plot(lambda x: np.sin(x), -5, 5)``."""
    thing = {"type": "graph", "x": _check.span(x_min, x_max, "x", "plot"), "color": _check.colour(color)}
    _host.plot(thing, Values(_function(formula, "x", "plot"), 1, 1, "plot"))


def plot_parametric(x_func, y_func=None, z_func=None, t_min=None, t_max=None, color=None):
    """Plot a curve with the parameter t, in 2D or 3D.

    ``plot_parametric('cos(t)', 'sin(t)', 0, 2*np.pi)`` has a function for each coordinate, and
    ``plot_parametric(lambda t: [np.cos(t), np.sin(t), t], 0, 2*np.pi)`` has one for all of them.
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
    """Plot the curve ``f(x, y) = 0``, for example ``plot_implicit('x**2 + y**2 - 4', -3, 3, -3, 3)``."""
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
    """Plot the surface ``z = f(x, y)``, for example ``plot_surface('sin(x)*cos(y)', -5, 5, -5, 5)``.

    Without a color the height gives the color. ``grid=False`` leaves out the lines on the surface.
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
    """Plot ``f(x, y, z) = 0``, for example ``plot_implicit_3d('x**2 + y**2 + z**2 - 4', -3, 3, -3, 3, -3, 3)``.

    Without a color the height gives the color. ``grid=False`` leaves out the lines on the surface.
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
