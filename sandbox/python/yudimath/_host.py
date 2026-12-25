"""The way to the scene. The other side is `sandbox/session.ts`."""

import json

import _yudimath_host
import numpy as np

from . import _check


class LimitError(Exception):
    """The code draws more than one run may draw."""


#: The names of the sliders, and the variables of the code that runs now
_sliders = ()
_variables = {}
#: 2 or 3, as the frame whose code runs
_dimension = 2
#: How far the coordinates go that the user sees
_seen = 0.0


def start(sliders, variables, dimension=2, seen=0.0):
    global _sliders, _variables, _dimension, _seen
    _sliders, _variables, _dimension, _seen = sliders, variables, dimension, seen


def dimension():
    return _dimension


def seen():
    return _seen


def parameters():
    """The sliders with their present values. The code can change them like every other variable."""
    values = {name: _variables.get(name) for name in _sliders}
    return {name: value for name, value in values.items() if isinstance(value, (int, float))}


def add(thing, **arrays):
    """Adds an object to the scene. Large lists of numbers are arrays with one dimension."""
    text = json.dumps({**thing, "line": _check.user_line()})
    _raise(_yudimath_host.add(text, {name: np.ascontiguousarray(array) for name, array in arrays.items()}))


def note(function, text):
    """Tells the user something about what a function drew. The run goes on."""
    line = _check.user_line()
    place = "" if line is None else f"Line {line}: "
    _yudimath_host.note(f"{place}{function}() {text}")


def plot(thing, values):
    """Samples a function and adds the curve or the surface to the scene."""
    problem = _yudimath_host.plot(json.dumps({**thing, "line": _check.user_line()}), values)
    if values.error is not None:
        raise values.error
    _raise(problem)


def _raise(problem):
    if problem is not None:
        raise LimitError(problem)
