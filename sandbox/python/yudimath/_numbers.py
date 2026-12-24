"""Derivatives, integrals and differential equations of the user's functions, as numbers."""

import math

import numpy as np

from . import _series
from ._evaluate import values_at

#: The parts of an integral that may be split again, and the error compared with the size of the integral
SPLITS, EXACT = 60, 1e-10
#: Steps of `solve` for the whole range at least, and in one direction at most
STEPS, STEPS_MOST = 200, 20_000


def slope_at(values, at):
    """The derivative at one place, and None or the reason why there is none."""
    value = values_at(values, np.array([at]))[0, 0]
    if not math.isfinite(value):
        return math.nan, "the function has no value there"
    try:
        exact = float(_series.slope(values.function, [np.array([at])])[0])
        if math.isfinite(exact):
            return exact, None
    except _series.Unknown:
        pass
    return _measured(lambda places: values_at(values, places)[0], at, value)


def _size_of_steps(at):
    """A wave is as narrow far away as near 0, so steps only grow where doubles have no smaller ones."""
    return np.maximum(1.0, 1e-8 * np.abs(at))


def _sides(function, at, value, steps):
    """The slopes to both sides for each step, and what rounding of the values can add to them."""
    # Far from 0 a place is rounded, so the step is what it really is
    above, below = at + steps, at - steps
    high, low = function(above), function(below)
    noise = 4 * np.finfo(float).eps * np.maximum(np.maximum(np.abs(high), np.abs(low)), np.abs(value)) / steps
    return (high - value) / (above - at), (value - low) / (at - below), noise


def _measured(function, at, value):
    """From values on both sides. At a corner the two sides stay different, however near they are."""
    size = _size_of_steps(at)
    right, left, noise = _sides(function, at, value, size * np.array([1e-3, 1e-5]))
    if not np.isfinite([right, left]).all():
        return math.nan, "the function has no value on one side"
    gap = np.abs(right - left)
    largest = np.maximum(np.abs(right), np.abs(left))
    if largest[1] > 5 * largest[0] and largest[1] > 1:
        return math.nan, "the graph is vertical there or has a jump"
    if gap[1] > 0.5 * gap[0] and gap[1] > 1e-5 * max(1.0, largest[1]) + 2 * noise[1]:
        return math.nan, "the graph has a corner there, with another slope on each side"
    # Two steps on each side cancel the bend there, which can be another one on the other side
    right, left, _ = _sides(function, at, value, size * np.array([1e-4, 2e-4]))
    near, far = (right + left) / 2
    return float(2 * near - far), None


def slopes(values, inputs, axis=0):
    """The derivative along one variable at many places. Where it has none, there is no number."""
    try:
        return _series.slope(values.function, inputs, axis)
    except _series.Unknown:
        pass
    at = inputs[axis]
    step = 6e-6 * _size_of_steps(at)

    def function(places):
        return values_at(values, *inputs[:axis], places, *inputs[axis + 1 :])[0]

    here = function(at)
    right, left, noise = _sides(function, at, here, step)
    wide_right, wide_left, _ = _sides(function, at, here, 4 * step)
    # As in `_measured`: a corner has the same gap between its sides, however near they are
    gap = np.abs(right - left)
    is_corner = (gap > 0.5 * np.abs(wide_right - wide_left)) & (gap > 1e-4 * np.maximum(1, np.maximum(np.abs(left), np.abs(right))) + 2 * noise)
    return np.where(is_corner, np.nan, (left + right) / 2)


# The nodes of Gauss and Kronrod with 7 and 15 points. The 7 are inside the 15, so the difference shows the error
_NODES = np.array([
    0.991455371120812639206854697526329, 0.949107912342758524526189684047851, 0.864864423359769072789712788640926,
    0.741531185599394439863864773280788, 0.586087235467691130294144691693013, 0.405845151377397166906606412076961,
    0.207784955007898467600689403773245, 0.0,
])  # fmt: skip
_WEIGHTS = np.array([
    0.022935322010529224963732008058970, 0.063092092629978553290700663189204, 0.104790010322250183839876322541518,
    0.140653259715525918745189590510238, 0.169004726639267902826583426598550, 0.190350578064785409913256402421014,
    0.204432940075298892414161999234649, 0.209482141084727828012999174891714,
])  # fmt: skip
_FEWER = np.array([0.129484966168869693270611432679082, 0.279705391489276667901467771423780,
                   0.381830050505118944950369775488975, 0.417959183673469387755102040816327])  # fmt: skip
NODES = np.concatenate([-_NODES[:-1], _NODES[::-1]])
WEIGHTS = np.concatenate([_WEIGHTS[:-1], _WEIGHTS[::-1]])
_GAUSS = np.zeros(15)
_GAUSS[[1, 3, 5, 7, 9, 11, 13]] = [*_FEWER, *_FEWER[2::-1]]
# Just inside both ends, outside of the nodes. A jump there would not be seen
_ENDS = np.array([-1.0, 1.0]) * (1 - 1e-7)
#: What the polynomial through the nodes has at the ends
_EXPECTED = np.array([[np.prod([(end - other) / (node - other) for other in NODES if other != node]) for node in NODES] for end in _ENDS])


def integral(function, start, end):
    """The integral, or None when it cannot be found: a pole is in the range, or the function has no value in a part of it.

    `function` takes and gives an array.
    """
    # Not in the middle, because a jump or a corner often is at a round number
    edges = start + (end - start) * np.array([0, 0.2389, 0.4983, 0.7611, 1])
    done, total = 0.0, 0.0
    parts = np.stack([edges[:-1], edges[1:]], axis=1)
    size = None
    for _ in range(SPLITS):
        middle, half = parts.mean(axis=1), (parts[:, 1] - parts[:, 0]) / 2
        values = function((middle[:, None] + half[:, None] * np.append(NODES, _ENDS)).ravel()).reshape(-1, 17)
        if not np.isfinite(values).all():
            return None
        values, ends = values[:, :15], values[:, 15:]
        missed = half * (1 - NODES[-1]) * np.abs(ends - values @ _EXPECTED.T).max(axis=1)
        fine, coarse = half * (values @ WEIGHTS), half * (values @ _GAUSS)
        amount = half * (np.abs(values) @ WEIGHTS)
        if size is None:
            size = amount.sum()
        elif amount.sum() + total > 1e6 * max(size, 1e-300):
            return None
        # Each part may have its share of the error
        is_good = np.maximum(np.abs(fine - coarse), missed) <= np.maximum(EXACT * max(size, total) * half / (end - start), 1e-15 * amount)
        done += fine[is_good].sum()
        total += amount[is_good].sum()
        parts, middle = parts[~is_good], middle[~is_good]
        if len(parts) == 0:
            return float(done)
        if len(parts) > 20_000:
            return None
        parts = np.concatenate([np.stack([parts[:, 0], middle], axis=1), np.stack([middle, parts[:, 1]], axis=1)])
        if (parts[:, 1] - parts[:, 0]).max() <= 1e-13 * (end - start):
            # Only a jump is left, whose place is known to 13 digits. Beside a pole the values are too large for that
            rest = np.abs(fine[~is_good]).sum()
            return float(done + fine[~is_good].sum()) if rest <= 1e-9 * max(size, total, 1e-300) else None
    return None


# The method of Dormand and Prince of order 5. The last row is the one of order 5, so its slope starts the next step
_AT = (1 / 5, 3 / 10, 4 / 5, 8 / 9, 1, 1)
_FROM = (
    (1 / 5,),
    (3 / 40, 9 / 40),
    (44 / 45, -56 / 15, 32 / 9),
    (19372 / 6561, -25360 / 2187, 64448 / 6561, -212 / 729),
    (9017 / 3168, -355 / 33, 46732 / 5247, 49 / 176, -5103 / 18656),
    (35 / 384, 0, 500 / 1113, 125 / 192, -2187 / 6784, 11 / 84),
)
_ERROR = (71 / 57600, 0, -71 / 16695, 71 / 1920, -17253 / 339200, 22 / 525, -1 / 40)


def solve(slope, x, y, end, tolerance=1e-9):
    """The solution of y' = slope(x, y) through a point up to `end`, as x, y and slope in three arrays.

    It ends earlier where the solution grows without end, or where the slope has no value.
    """
    room = end - x
    most = abs(room) / STEPS
    k = slope(x, y)
    found = [(x, y, k)]
    if not math.isfinite(k) or room == 0:
        return np.array(found).T
    step = math.copysign(most / 10, room)
    for _ in range(STEPS_MOST):
        if abs(end - x) <= abs(step):
            step = end - x
        rates = [k]
        for part, row in zip(_AT, _FROM):
            after = y + step * sum(weight * rate for weight, rate in zip(row, rates))
            rates.append(slope(x + part * step, after) if math.isfinite(after) else math.nan)
        error = abs(step * sum(weight * rate for weight, rate in zip(_ERROR, rates)))
        allowed = tolerance * max(1.0, abs(y), abs(after))
        if math.isfinite(error) and error <= allowed:
            x, y, k = end if step == end - x else x + step, after, rates[-1]
            found.append((x, y, k))
            # So far away that only a pole of the solution can be the reason
            if x == end or abs(y) > 1e8 * max(1.0, abs(found[0][1])):
                break
        factor = 0.9 * (allowed / error) ** 0.2 if error > 0 and math.isfinite(error) else 0.2 if not error == 0 else 5
        step = math.copysign(min(most, abs(step) * min(5.0, max(0.2, factor))), room)
        if abs(step) <= 1e-13 * max(1.0, abs(x)):
            break
    return np.array(found).T


def between(x, y, k, count=4):
    """More points on the way from step to step, from the values and the slopes."""
    if len(x) < 2:
        return x, y
    part = np.arange(count) / count
    step = np.diff(x)[:, None]
    near, far = (1 + 2 * part) * (1 - part) ** 2, part**2 * (3 - 2 * part)
    rises, falls = part * (1 - part) ** 2, part**2 * (part - 1)
    many = near * y[:-1, None] + far * y[1:, None] + step * (rises * k[:-1, None] + falls * k[1:, None])
    return np.append((x[:-1, None] + step * part).ravel(), x[-1]), np.append(many.ravel(), y[-1])
