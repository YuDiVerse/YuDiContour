"""Exact derivatives. A number with its powers of a small step h goes through the function, as `a + b·h + c·h² + …`.

The coefficient of h is the derivative, and the others are those of the Taylor polynomial. Nothing is divided by a
small number, so there is no rounding error as in (f(x + h) - f(x)) / h.
"""

import math

import numpy as np


class Unknown(Exception):
    """The function does something that has no rule here, or it has a corner at this place."""


class Series:
    """`parts[k]` belongs to h to the power k. Every part is a number, or an array for many places at once."""

    __slots__ = ("parts",)

    def __init__(self, parts):
        self.parts = parts

    # Functions of NumPy ask here first, also for an array on their left side
    def __array_ufunc__(self, ufunc, method, *inputs, **keywords):
        rule = _RULES.get(ufunc.__name__)
        if method != "__call__" or keywords or rule is None:
            raise Unknown(f"np.{ufunc.__name__}")
        return rule(*inputs)

    def __array_function__(self, function, types, arguments, keywords):
        if function is not np.where or len(arguments) != 3 or keywords:
            raise Unknown(f"np.{function.__name__}")
        condition, first, second = arguments
        order = max(len(one.parts) for one in (first, second) if isinstance(one, Series))
        pairs = zip(_series(first, order).parts, _series(second, order).parts)
        return Series([np.where(condition, one, other) for one, other in pairs])

    def __add__(self, other): return _add(self, other)
    def __radd__(self, other): return _add(other, self)
    def __sub__(self, other): return _add(self, _scaled(other, -1))
    def __rsub__(self, other): return _add(other, _scaled(self, -1))
    def __mul__(self, other): return _multiply(self, other)
    def __rmul__(self, other): return _multiply(other, self)
    def __truediv__(self, other): return _divide(self, other)
    def __rtruediv__(self, other): return _divide(other, self)
    def __pow__(self, other): return _power(self, other)
    def __rpow__(self, other): return _power(other, self)
    def __neg__(self): return _scaled(self, -1)
    def __pos__(self): return self
    def __abs__(self): return _absolute(self)
    def __lt__(self, other): return _compared(self, other, np.less)
    def __le__(self, other): return _compared(self, other, np.less_equal)
    def __gt__(self, other): return _compared(self, other, np.greater)
    def __ge__(self, other): return _compared(self, other, np.greater_equal)
    __eq__ = None
    __hash__ = None

    def __float__(self):
        # As math.sin does. The result would be a number without its derivatives
        raise Unknown("a function of math")


def _series(value, order):
    if isinstance(value, Series):
        return value
    return Series([np.asarray(value, dtype=float), *[0.0] * (order - 1)])


def _both(a, b):
    order = len(a.parts) if isinstance(a, Series) else len(b.parts)
    return _series(a, order).parts, _series(b, order).parts


def _compared(a, b, compare):
    """At the border itself the function can have a corner or a jump."""
    first, second = _both(a, b)
    if np.any(first[0] == second[0]):
        raise Unknown("a place where two rules meet")
    return compare(first[0], second[0])


def _add(a, b):
    return Series([one + other for one, other in zip(*_both(a, b))])


def _scaled(a, factor):
    return Series([factor * part for part in a.parts]) if isinstance(a, Series) else factor * np.asarray(a, dtype=float)


def _multiply(a, b):
    first, second = _both(a, b)
    return Series([sum(first[i] * second[k - i] for i in range(k + 1)) for k in range(len(first))])


def _divide(a, b):
    first, second = _both(a, b)
    parts = []
    for k in range(len(first)):
        parts.append((first[k] - sum(second[i] * parts[k - i] for i in range(1, k + 1))) / second[0])
    return Series(parts)


def _power(a, b):
    if isinstance(b, Series):
        # A number such as 2 + 0·h is a number
        if any(np.any(part) for part in b.parts[1:]):
            return _exponential(_multiply(b, _logarithm(a) if isinstance(a, Series) else np.log(a)))
        b = b.parts[0]
    if not isinstance(a, Series):
        return np.power(np.asarray(a, dtype=float), b)
    if np.ndim(b) > 0:
        return _exponential(_multiply(_logarithm(a), b))
    exponent = float(b)
    if exponent.is_integer() and exponent >= 0:
        # Without a division, so it also works at 0
        result, base, left = _series(1.0, len(a.parts)), a, int(exponent)
        while left:
            if left & 1:
                result = _multiply(result, base)
            left >>= 1
            if left:
                base = _multiply(base, base)
        return result
    base = a.parts
    parts = [np.power(base[0], exponent)]
    for k in range(1, len(base)):
        parts.append(sum((exponent * i - (k - i)) * base[i] * parts[k - i] for i in range(1, k + 1)) / (k * base[0]))
    return Series(parts)


def _exponential(a):
    parts = [np.exp(a.parts[0])]
    for k in range(1, len(a.parts)):
        parts.append(sum(i * a.parts[i] * parts[k - i] for i in range(1, k + 1)) / k)
    return Series(parts)


def _logarithm(a):
    base = a.parts
    parts = [np.log(base[0])]
    for k in range(1, len(base)):
        parts.append((base[k] - sum(i * parts[i] * base[k - i] for i in range(1, k)) / k) / base[0])
    return Series(parts)


def _pair(a, first, second, sign):
    """sin and cos, or sinh and cosh: each is the derivative of the other one, perhaps with another sign."""
    one, two = [first(a.parts[0])], [second(a.parts[0])]
    for k in range(1, len(a.parts)):
        one.append(sum(i * a.parts[i] * two[k - i] for i in range(1, k + 1)) / k)
        two.append(sign * sum(i * a.parts[i] * one[k - i] for i in range(1, k + 1)) / k)
    return Series(one), Series(two)


def _sine(a): return _pair(a, np.sin, np.cos, -1)
def _hyperbolic(a): return _pair(a, np.sinh, np.cosh, 1)


def _tangent(a, function, sign):
    """tan and tanh from t' = 1 ± t²."""
    parts = [function(a.parts[0])]
    slope = [1 + sign * parts[0] ** 2]
    for k in range(1, len(a.parts)):
        parts.append(sum(i * a.parts[i] * slope[k - i] for i in range(1, k + 1)) / k)
        slope.append(sign * sum(parts[i] * parts[k - i] for i in range(k + 1)))
    return Series(parts)


def _integrated(a, start, slope):
    """The function whose derivative is `slope(a)`, with this value at the place itself."""
    rate = slope(Series(a.parts)).parts if len(a.parts) > 1 else []
    parts = [start(a.parts[0])]
    for k in range(1, len(a.parts)):
        parts.append(sum(i * a.parts[i] * rate[k - i] for i in range(1, k + 1)) / k)
    return Series(parts)


def _absolute(a):
    sign = np.sign(a.parts[0])
    if np.any(sign == 0):
        raise Unknown("a corner")
    return _scaled(a, sign)


def _steps(function):
    """floor and others: constant between the jumps."""
    def rule(a):
        value = function(a.parts[0])
        if np.any(function(np.nextafter(a.parts[0], np.inf)) != function(np.nextafter(a.parts[0], -np.inf))):
            raise Unknown("a jump")
        return _series(value, len(a.parts))
    return rule


def _larger(sign):
    def rule(a, b):
        first, second = _both(a, b)
        if np.any(first[0] == second[0]):
            raise Unknown("a place where two rules meet")
        is_first = sign * first[0] > sign * second[0]
        return Series([np.where(is_first, one, other) for one, other in zip(first, second)])
    return rule


def _root(a):
    return _power(a, 0.5)


def _cube_root(a):
    sign = np.sign(a.parts[0])
    return _scaled(_power(_scaled(a, sign), 1 / 3), sign)


def _angle(y, x):
    """arctan2: its derivative is that of arctan(y/x), also where x is 0."""
    up, along = _both(y, x)
    size = _multiply(Series(along), Series(along)) + _multiply(Series(up), Series(up))
    order = len(up)
    slope = lambda parts: Series([*[(k + 1) * parts[k + 1] for k in range(order - 1)], 0.0])
    rate = _divide(_multiply(Series(along), slope(up)) - _multiply(Series(up), slope(along)), size).parts
    return Series([np.arctan2(up[0], along[0]), *[rate[k - 1] / k for k in range(1, order)]])


_RULES = {
    "add": _add, "subtract": lambda a, b: _add(a, _scaled(b, -1)), "multiply": _multiply, "divide": _divide, "true_divide": _divide,
    "power": _power, "float_power": _power, "negative": lambda a: _scaled(a, -1), "positive": lambda a: a,
    "square": lambda a: _multiply(a, a), "reciprocal": lambda a: _divide(1.0, a), "absolute": _absolute, "fabs": _absolute,
    "exp": _exponential, "exp2": lambda a: _exponential(_scaled(a, math.log(2))), "expm1": lambda a: _add(_exponential(a), -1.0),
    "log": _logarithm, "log2": lambda a: _scaled(_logarithm(a), 1 / math.log(2)), "log10": lambda a: _scaled(_logarithm(a), 1 / math.log(10)),
    "log1p": lambda a: _logarithm(_add(a, 1.0)), "sqrt": _root, "cbrt": _cube_root,
    "sin": lambda a: _sine(a)[0], "cos": lambda a: _sine(a)[1], "tan": lambda a: _tangent(a, np.tan, 1),
    "sinh": lambda a: _hyperbolic(a)[0], "cosh": lambda a: _hyperbolic(a)[1], "tanh": lambda a: _tangent(a, np.tanh, -1),
    "arcsin": lambda a: _integrated(a, np.arcsin, lambda u: _power(1.0 - u * u, -0.5)),
    "arccos": lambda a: _integrated(a, np.arccos, lambda u: _scaled(_power(1.0 - u * u, -0.5), -1)),
    "arctan": lambda a: _integrated(a, np.arctan, lambda u: _divide(1.0, 1.0 + u * u)),
    "arcsinh": lambda a: _integrated(a, np.arcsinh, lambda u: _power(1.0 + u * u, -0.5)),
    "arccosh": lambda a: _integrated(a, np.arccosh, lambda u: _divide(1.0, _root(u - 1.0) * _root(u + 1.0))),
    "arctanh": lambda a: _integrated(a, np.arctanh, lambda u: _divide(1.0, 1.0 - u * u)),
    "arctan2": _angle, "hypot": lambda a, b: _root(_add(_power(a, 2), _power(b, 2))),
    "maximum": _larger(1), "minimum": _larger(-1), "fmax": _larger(1), "fmin": _larger(-1),
    "sign": _steps(np.sign), "floor": _steps(np.floor), "ceil": _steps(np.ceil), "trunc": _steps(np.trunc), "rint": _steps(np.rint),
    "deg2rad": lambda a: _scaled(a, math.pi / 180), "radians": lambda a: _scaled(a, math.pi / 180),
    "rad2deg": lambda a: _scaled(a, 180 / math.pi), "degrees": lambda a: _scaled(a, 180 / math.pi),
    "less": lambda a, b: _compared(a, b, np.less), "less_equal": lambda a, b: _compared(a, b, np.less_equal),
    "greater": lambda a, b: _compared(a, b, np.greater), "greater_equal": lambda a, b: _compared(a, b, np.greater_equal),
}  # fmt: skip


def taylor(function, at, order):
    """The coefficients of the Taylor polynomial at a place, from the constant up. `Unknown` when a rule is missing."""
    parts = _through(function, [np.float64(at)], 0, order + 1)
    return np.array([float(part) for part in parts])


def slope(function, inputs, axis=0):
    """The derivative along one of the variables, at many places at once."""
    value, found = _through(function, inputs, axis, 2)
    # The rule for log gives 1/x also below 0, where there is no log
    return np.broadcast_to(np.where(np.isfinite(value), found, np.nan), np.shape(inputs[0])).astype(float)


def _through(function, inputs, axis, order):
    moved = list(inputs)
    moved[axis] = Series([inputs[axis], *[1.0 if k == 1 else 0.0 for k in range(1, order)]])
    with np.errstate(all="ignore"):
        try:
            result = function(*moved)
        except Unknown:
            raise
        except Exception as error:
            raise Unknown(str(error)) from None
    if not isinstance(result, Series):
        # It does not depend on this variable
        try:
            result = _series(np.asarray(result, dtype=float), order)
        except (TypeError, ValueError):
            raise Unknown("another kind of value") from None
    return result.parts
