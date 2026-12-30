"""Checks the arguments of the drawing functions. Every message says which function and which argument."""

import math
import re
import sys

import numpy as np

from . import _bent

#: The file name of the user's code in a traceback
CODE = "<code>"

_COLOUR = re.compile(r"#?([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})", re.IGNORECASE)


def user_line():
    """The line of the user's code that is running now, or None."""
    frame = sys._getframe(1)
    while frame is not None:
        if frame.f_code.co_filename == CODE:
            return frame.f_lineno
        frame = frame.f_back
    return None


def colour(value, default="#3b82f6"):
    """`#rrggbb`, or `#rrggbbaa` when it is transparent. Accepts every CSS hex form, with or without `#`."""
    if value is None:
        return default
    match = _COLOUR.fullmatch(value.strip()) if isinstance(value, str) else None
    if match is None:
        raise ValueError(
            f"The color {str(value)[:40]!r} is not valid. Write it as '#ff0000', '#f00', "
            "or '#ff000080' for a transparent one"
        )
    digits = match[1].lower()
    if len(digits) < 6:
        digits = "".join(digit * 2 for digit in digits)
    return "#" + (digits[:6] if digits[6:] == "ff" else digits)


def number(value, name):
    try:
        result = float(value)
    except (TypeError, ValueError):
        raise TypeError(f"{name} must be a number, not {str(value)[:40]!r}") from None
    if not math.isfinite(result):
        raise ValueError(f"{name} must be a finite number, not {result}")
    return result


def span(minimum, maximum, letter, function):
    """The two ends of a range, in the right order."""
    if minimum is None and maximum is None and (whole := _bent.span_of(letter, function)):
        return list(whole)
    if minimum is None or maximum is None:
        name = _bent.name_of(letter, function)
        raise TypeError(f"{function}() needs {letter}_min and {letter}_max" + ("" if name == letter else f", the ends of {name}"))
    start = number(minimum, f"{function}() {letter}_min")
    end = number(maximum, f"{function}() {letter}_max")
    if not start < end:
        raise ValueError(f"{function}() {letter}_min must be less than {letter}_max")
    return [start, end]


def resolution(value, default, largest, function):
    if value is None:
        return default
    cells = int(number(value, f"{function}() resolution"))
    if not 2 <= cells <= largest:
        raise ValueError(f"{function}() resolution must be from 2 to {largest}, not {cells}")
    return cells


def point(value, name):
    """A list with two or three numbers."""
    try:
        values = np.asarray(value, dtype=float)
    except (TypeError, ValueError):
        raise TypeError(f"{name} must be a list of numbers, not {str(value)[:40]}") from None
    if values.shape not in ((2,), (3,)):
        raise ValueError(f"{name} must have two or three numbers, but its shape is {values.shape}")
    if not np.isfinite(values).all():
        raise ValueError(f"{name} must have finite numbers, not {values.tolist()}")
    return values.tolist()


def matrix(value, function):
    try:
        values = np.asarray(value, dtype=float)
    except (TypeError, ValueError):
        raise TypeError(f"{function}() needs a matrix of numbers whose rows have the same length") from None
    if values.ndim != 2 or values.size == 0:
        raise ValueError(f"{function}() needs a matrix with rows and columns, but the shape is {values.shape}")
    if not np.isfinite(values).all():
        raise ValueError(f"{function}() needs a matrix of finite numbers")
    return values


def one_of(value, names, what, more=None):
    if isinstance(value, str) and value in names:
        return value
    raise ValueError(f"{what} must be {', '.join(map(repr, names))}{f' {more}' if more else ''}, not {str(value)[:40]!r}")


def whole(value, name, least, most):
    result = number(value, name)
    if result != int(result) or not least <= result <= most:
        raise ValueError(f"{name} must be a whole number from {least} to {most}, not {value}")
    return int(result)


def positive(value, name):
    result = number(value, name)
    if result <= 0:
        raise ValueError(f"{name} must be more than 0, not {value}")
    return result
