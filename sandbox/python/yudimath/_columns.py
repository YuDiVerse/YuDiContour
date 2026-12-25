"""Lists of measured values: what the charts and the statistics take. A missing value is never a 0, and the user reads how many there are."""

import math

import numpy as np

from . import _check, _host

#: Colours that people with every kind of sight can tell apart, and signs, so that the colour is never the only difference
PALETTE = ("#3b82f6", "#e69f00", "#009e73", "#cc79a7", "#d55e00", "#56b4e9")
SIGNS = ("circle", "triangle", "square", "diamond", "cross", "ring")
#: See `LIMITS.legendText`
LONGEST_TEXT = 60


def numbers(values, name):
    """A list of numbers. What is missing stays `nan`."""
    try:
        result = np.asarray(values, dtype=float)
    except (TypeError, ValueError):
        raise TypeError(f"{name} must be a list of numbers, not {str(values)[:40]}") from None
    if result.ndim != 1:
        raise ValueError(f"{name} must be a list of numbers, but its shape is {result.shape}")
    if np.isinf(result).any():
        raise ValueError(f"{name} must have finite numbers")
    return result


def names(values, name):
    """A list of whole texts, so that long ones that begin in the same way stay different. A missing one is empty."""
    result = [_name(value) for value in (values.tolist() if hasattr(values, "tolist") else values)]
    if any(isinstance(value, (list, tuple, dict)) for value in values):
        raise TypeError(f"{name} must be a list of names")
    return result


def _name(value):
    if value is None or (isinstance(value, float) and math.isnan(value)):
        return ""
    if isinstance(value, float) and value.is_integer():
        value = int(value)
    return " ".join(str(value).split())


def short(value):
    """A name from somebody's data, for a legend or a label."""
    text = _name(value)
    return text if len(text) <= 40 else f"{text[:39]}…"


def complete(function, least=1, **lists):
    """The lists without the rows in which a number is missing. A note says how many there were."""
    given = {name: numbers(values, f"{function}() {name}") for name, values in lists.items()}
    sizes = {name: len(values) for name, values in given.items()}
    if len(set(sizes.values())) > 1:
        raise ValueError(f"{function}() needs lists of the same length, not {', '.join(f'{size} values for {name}' for name, size in sizes.items())}")
    is_there = np.all([~np.isnan(values) for values in given.values()], axis=0)
    left_out(function, int((~is_there).sum()))
    if is_there.sum() < least:
        raise ValueError(f"{function}() needs at least {least} {'value' if least == 1 else 'values'}, not {int(is_there.sum())}")
    return [values[is_there] for values in given.values()], is_there


def is_constant(values):
    """Whether all numbers are the same but for rounding. The mean of 0.1, 0.1 and 0.1 is not 0.1, so their spread is not 0."""
    return bool(np.ptp(values) <= 1e-13 * np.abs(values).max())


def left_out(function, count):
    if count:
        _host.note(function, f"left out {count:,} {'row' if count == 1 else 'rows'} with a missing value")


def table(points, function, least=1):
    """Rows of numbers, one for each point, without the rows that miss one."""
    try:
        values = np.asarray(points, dtype=float)
    except (TypeError, ValueError):
        raise TypeError(f"{function}() needs rows of numbers that have the same length") from None
    if values.ndim != 2 or values.shape[1] == 0:
        raise ValueError(f"{function}() needs a row of numbers for each point, but the shape is {values.shape}")
    if np.isinf(values).any():
        raise ValueError(f"{function}() needs finite numbers")
    is_there = ~np.isnan(values).any(axis=1)
    left_out(function, int((~is_there).sum()))
    if is_there.sum() < least:
        raise ValueError(f"{function}() needs at least {least} points, not {int(is_there.sum())}")
    return values[is_there], is_there


def groups_of(values, name, most=len(PALETTE)):
    """The different names in a list, sorted, so that a part of the data has the same colours, and the number of the name of each row."""
    texts = names(values, name)
    found = sorted(set(texts), key=_order)
    if len(found) > most:
        raise ValueError(f"{name} has {len(found)} different values, and people can tell at most {most} colors apart. Join some of them")
    places = {text: index for index, text in enumerate(found)}
    return found, np.array([places[text] for text in texts], dtype=int)


def _order(text):
    """Numbers by their size, and then the texts."""
    try:
        number = float(text)
    except ValueError:
        number = math.nan
    return (1, 0.0, text) if math.isnan(number) else (0, number, text)


def palette(colours, name):
    """The colours of the user, or ours."""
    if colours is None:
        return PALETTE
    if isinstance(colours, str) or not hasattr(colours, "__len__") or len(colours) == 0:
        raise TypeError(f"{name} must be a list of colors")
    return [_check.colour(colour) for colour in colours]


def bytes_of(colour):
    digits = colour[1:] + ("ff" if len(colour) == 7 else "")
    return [int(digits[at : at + 2], 16) for at in range(0, 8, 2)]


def show_legend(drawing, title, entries=(), scale=None):
    """`entries` are texts with a colour and perhaps a sign. `scale` has colours and the numbers below them."""
    listed = [{"text": text[:LONGEST_TEXT], "color": colour, **({"sign": sign[0]} if sign else {})} for text, colour, *sign in entries]
    more = {} if scale is None else {"scale": {"colors": list(scale[0]), "texts": list(scale[1])}}
    drawing.add({"type": "legend", "title": title[:LONGEST_TEXT], "entries": listed, **more})
