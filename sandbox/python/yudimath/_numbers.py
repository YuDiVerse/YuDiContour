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
    place = np.array([float(at)])
    value = values_at(values, place)[0]
    if not math.isfinite(value[0]):
        return math.nan, "the function has no value there"
    try:
        exact = float(_series.slope(values.function, [place])[0])
        if math.isfinite(exact):
            return exact, None
    except _series.Unknown:
        pass
    slope, reason = _measured(lambda places: values_at(values, places)[0], place, value)
    return float(slope[0]), _REASONS[reason[0]]


#: Why there is no slope, by the number that `_measured` gives
_REASONS = (
    None, "the function has no value on one side", "the graph is vertical there or has a jump",
    "the graph has a corner there, with another slope on each side", "the slope changes too quickly beside it",
)  # fmt: skip


def _size_of_steps(at):
    """A wave is as narrow far away as near 0, so steps only grow where doubles have no smaller ones."""
    return np.maximum(1.0, 1e-8 * np.abs(at))


def _sides(function, at, value, steps):
    """The slopes to both sides for each step, and what rounding of the values can add to them."""
    # Far from 0 a place is rounded, so the step is what it really is
    above, below = at + steps, at - steps
    high, low = (function(places.ravel()).reshape(places.shape) for places in (above, below))
    with np.errstate(all="ignore"):
        noise = 4 * np.finfo(float).eps * np.maximum(np.maximum(np.abs(high), np.abs(low)), np.abs(value)) / steps
        return (high - value) / (above - at), (value - low) / (at - below), noise


def _measured(function, at, value):
    """The slopes at many places from values beside them, and the number of a reason where there is none.

    Every step is half of the one before, from a wide one to the last digits. The best one is where the results change
    least: a narrow wave or the end of the function needs a small step, and rounding spoils the smallest ones.
    """
    steps = 2e-3 * _size_of_steps(at) * 0.5 ** np.arange(42)[:, None]
    # So near that the places themselves are rounded
    is_there = steps >= 256 * np.spacing(np.abs(at))
    right, left, noise = _sides(function, at, value, np.where(is_there, steps, steps[0]))
    sides, errors, ends = [], [], []
    columns = np.arange(len(at))
    with np.errstate(all="ignore"):
        for side in (right, left):
            is_known = np.isfinite(side) & is_there
            # Two steps cancel the bend on this side
            near = np.where(is_known[1:] & is_known[:-1], 2 * side[1:] - side[:-1], np.nan)
            changes = np.abs(np.diff(near, axis=0))
            error = np.maximum(changes[1:], changes[:-1]) + 4 * noise[3:]
            error = np.where(np.isfinite(error), error, np.inf)
            best = error.argmin(axis=0)
            sides.append(near[best + 2, columns])
            errors.append(error[best, columns])
            # The widest and the nearest step that say something, to see where it goes
            is_clear = is_known & (noise <= 1e-3 * np.maximum(np.abs(side), 1e-3))
            first, last = is_clear.argmax(axis=0), len(steps) - 1 - is_clear[::-1].argmax(axis=0)
            ends.append((np.abs(side[first, columns]), np.abs(side[last, columns])))
        (one, other), (error, other_error) = sides, errors
        largest = np.maximum(np.abs(one), np.abs(other))
        is_known = np.isfinite(error) & np.isfinite(other_error)
        is_exact = np.maximum(error, other_error) <= 1e-3 * largest + 1e-7
        is_corner = np.abs(one - other) > 1e-5 * np.maximum(1.0, largest) + 10 * (error + other_error)
        is_steep = np.maximum(ends[0][1], ends[1][1]) > 1.5 * np.maximum(ends[0][0], ends[1][0])
    reason = np.select([~is_known, is_exact & ~is_corner, is_exact, is_steep], [1, 0, 3, 2], 4)
    return np.where(reason == 0, (one + other) / 2, np.nan), reason


def slopes(values, inputs, axis=0):
    """The derivative along one variable at many places. Where it has none, there is no number."""
    try:
        return _series.slope(values.function, inputs, axis)
    except _series.Unknown:
        pass
    at = inputs[axis]

    def beside(those):
        others = [np.asarray(row)[those] for row in inputs]

        def function(places):
            # The other variables stay as they are, for each of the steps
            rows = [np.tile(row, len(places) // len(row)) for row in others]
            return values_at(values, *rows[:axis], places, *rows[axis + 1 :])[0]
        return function

    everywhere = np.ones(at.shape, dtype=bool)
    here = beside(everywhere)(at)
    step = 6e-6 * _size_of_steps(at)
    right, left, noise = _sides(beside(everywhere), at, here, np.stack([step, 4 * step]))
    with np.errstate(all="ignore"):
        middle, wide = (left + right) / 2
        largest = np.maximum(np.abs(left[0]), np.abs(right[0]))
        # Good enough where a wider step gives the same, and both sides too. At the other places it needs a closer look
        is_good = (np.abs(middle - wide) <= 1e-6 * largest + 1e-8 + 4 * noise[0]) & (np.abs(right[0] - left[0]) <= 1e-4 * np.maximum(1, largest) + 2 * noise[0])
    result = np.where(is_good, middle, np.nan)
    unsure = ~is_good & np.isfinite(here)
    if unsure.any():
        result[unsure] = _measured(beside(unsure), at[unsure], here[unsure])[0]
    return result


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

    It ends earlier where the solution grows without end, or where the slope has no value. The second result is True when
    it ends because so many steps were not enough.
    """
    room = end - x
    most = abs(room) / STEPS
    k = slope(x, y)
    found = [(x, y, k)]
    if not math.isfinite(k) or room == 0:
        return np.array(found).T, False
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
    else:
        return np.array(found).T, True
    return np.array(found).T, False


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
