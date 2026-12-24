"""The way to the scene. The other side is `sandbox/session.ts`."""

import json

import _yudimath_host

from . import _check


class LimitError(Exception):
    """The code draws more than one run may draw."""


#: The names of the sliders, and the variables of the code that runs now
_sliders = ()
_variables = {}


def start(sliders, variables):
    global _sliders, _variables
    _sliders, _variables = sliders, variables


def parameters():
    """The sliders with their present values. The code can change them like every other variable."""
    values = {name: _variables.get(name) for name in _sliders}
    return {name: value for name, value in values.items() if isinstance(value, (int, float))}


def add(thing):
    """Adds an object to the scene."""
    _raise(_yudimath_host.add(json.dumps({**thing, "line": _check.user_line()})))


def plot(thing, values):
    """Samples a function and adds the curve or the surface to the scene."""
    problem = _yudimath_host.plot(json.dumps({**thing, "line": _check.user_line()}), values)
    if values.error is not None:
        raise values.error
    _raise(problem)


def _raise(problem):
    if problem is not None:
        raise LimitError(problem)
