"""The functions behind the distributions, with NumPy alone, because SciPy has 14 MB. Tests compare them with SciPy."""

import math

import numpy as np

#: Continued fractions and series stop here. They need about the square root of their largest argument
MOST_TERMS = 20_000
SMALL = 1e-300
PRECISE = 1e-16
#: A continued fraction is done when a step changes no more than this. Rounding changes the last digits for ever
SETTLED = 2e-15

_erfc = np.frompyfunc(math.erfc, 1, 1)
_lgamma = np.frompyfunc(math.lgamma, 1, 1)


def log_gamma(values):
    return np.asarray(_lgamma(np.asarray(values, dtype=float)), dtype=float)


def normal_above(z):
    """The chance of more than z. Exact in the upper tail too, where 1 minus the chance of less would give 0."""
    return 0.5 * np.asarray(_erfc(np.asarray(z, dtype=float) / math.sqrt(2)), dtype=float)


def gamma_parts(shape, x):
    """The chance of less and of more than x for a gamma distribution with the scale 1. Both are exact when they are small."""
    x = np.atleast_1d(np.asarray(x, dtype=float))
    below, above = np.zeros(x.shape), np.ones(x.shape)
    isinf = np.isposinf(x)
    below[isinf], above[isinf] = 1, 0
    inside = (x > 0) & ~isinf
    head = np.zeros(x.shape)
    head[inside] = np.exp(shape * np.log(x[inside]) - x[inside] - math.lgamma(shape))

    low = inside & (x < shape + 1)
    if low.any():
        at = x[low]
        term = total = np.full(at.shape, 1 / shape)
        for step in range(1, MOST_TERMS):
            term = term * at / (shape + step)
            total = total + term
            if (term <= PRECISE * total).all():
                break
        below[low] = np.minimum(1, head[low] * total)
        above[low] = 1 - below[low]
    high = inside & ~low
    if high.any():
        above[high] = np.minimum(1, head[high] * _gamma_fraction(shape, x[high]))
        below[high] = 1 - above[high]
    return below, above


def _gamma_fraction(shape, x):
    """The method of Lentz for the continued fraction of the upper part."""
    b = x + 1 - shape
    c = np.full(x.shape, 1 / SMALL)
    d = 1 / b
    result = d
    going = np.ones(x.shape, dtype=bool)
    for step in range(1, MOST_TERMS):
        a = -step * (step - shape)
        b = b + 2
        d = a * d + b
        d = 1 / np.where(np.abs(d) < SMALL, SMALL, d)
        c = b + a / c
        c = np.where(np.abs(c) < SMALL, SMALL, c)
        change = c * d
        # Each place ends on its own. Otherwise there is always one that rounding keeps going
        result = np.where(going, result * change, result)
        going &= np.abs(change - 1) > SETTLED
        if not going.any():
            break
    return result


def beta_parts(a, b, x):
    """The chance of less and of more than x for a beta distribution. Both are exact when they are small."""
    x = np.atleast_1d(np.asarray(x, dtype=float))
    return beta_parts_of(a, b, x, 1 - x)


def beta_parts_of(a, b, x, rest):
    """The same, with 1 - x given too. Near 1 the difference has lost its digits."""
    a, b = np.broadcast_to(np.asarray(a, dtype=float), x.shape), np.broadcast_to(np.asarray(b, dtype=float), x.shape)
    below, above = np.zeros(x.shape), np.ones(x.shape)
    ended = rest <= 0
    below[ended], above[ended] = 1, 0
    inside = (x > 0) & ~ended
    if inside.any():
        p, q, at, left = a[inside], b[inside], x[inside], rest[inside]
        head = np.exp(log_gamma(p + q) - log_gamma(p) - log_gamma(q) + p * np.log(at) + q * np.log(left))
        is_low = at < (p + 1) / (p + q + 2)
        # The fraction is quick on this side, and the other side is the mirror image
        first, second = np.where(is_low, p, q), np.where(is_low, q, p)
        part = np.minimum(1, head * _beta_fraction(first, second, np.where(is_low, at, left)) / first)
        below[inside], above[inside] = np.where(is_low, part, 1 - part), np.where(is_low, 1 - part, part)
    return below, above


def _beta_fraction(a, b, x):
    c = np.ones(x.shape)
    d = 1 - (a + b) * x / (a + 1)
    d = 1 / np.where(np.abs(d) < SMALL, SMALL, d)
    result = d
    going = np.ones(x.shape, dtype=bool)
    for step in range(1, MOST_TERMS):
        for factor in (
            step * (b - step) * x / ((a + 2 * step - 1) * (a + 2 * step)),
            -(a + step) * (a + b + step) * x / ((a + 2 * step) * (a + 2 * step + 1)),
        ):
            d = 1 + factor * d
            d = 1 / np.where(np.abs(d) < SMALL, SMALL, d)
            c = 1 + factor / c
            c = np.where(np.abs(c) < SMALL, SMALL, c)
            change = c * d
            result = np.where(going, result * change, result)
        going &= np.abs(change - 1) > SETTLED
        if not going.any():
            break
    return result


def solve(low, high, start, measure):
    """Where a function that only rises is 0, for many ranges at once.

    `measure(x)` gives the function and its slope. The method of Newton needs few steps where the slope helps, and
    everywhere else the range is halved.
    """
    low, high = np.array(low, dtype=float), np.array(high, dtype=float)
    x = np.clip(start, low, high)
    found, before = x.copy(), np.full(x.shape, math.inf)
    going = np.ones(x.shape, dtype=bool)
    while True:
        value, slope = measure(x)
        found = np.where(going, x, found)
        low, high = np.where(value < 0, x, low), np.where(value < 0, high, x)
        # Between very different numbers the middle of their sizes is quicker, and it finds small ones exactly
        near, far = np.minimum(np.abs(low), np.abs(high)), np.maximum(np.abs(low), np.abs(high))
        between = np.sqrt(np.maximum(near, SMALL)) * np.sqrt(far)
        isfar = (low * np.sign(high) >= 0) & (far > 4 * np.maximum(near, SMALL))
        middle = np.where(isfar, np.where(low + high < 0, -between, between), low + (high - low) / 2)
        better = x - value / slope
        size = np.abs(value)
        is_better = np.isfinite(better) & (better > low) & (better < high) & (size < before / 2)
        # Rounding of the function: the next steps would only go to and fro
        going &= ~((value == 0) | (is_better & (np.abs(better - x) <= 4 * PRECISE * np.abs(x))) | ((size < 1e-9) & (size >= before / 2)))
        going &= is_better | ((middle > low) & (middle < high))
        if not going.any():
            return found
        before = np.where(is_better, size, math.inf)
        x = np.where(going, np.where(is_better, better, middle), x)
