"""Distributions of random numbers: how likely they are, and samples that are the same for everybody."""

import math

import numpy as np

from . import _check
from ._check import positive, whole
from ._shapes import text
from ._special import beta_parts, beta_parts_of, gamma_parts, log_gamma, normal_above, solve

#: The largest count of tries, and the largest mean of a count
MOST_COUNT = 100_000
#: Degrees of freedom and shapes. A sum with more has too many parts
MOST_SHAPE = 1_000_000
INFINITY = math.inf


class Distribution:
    """How likely the values of a random number are. `distribution()` makes one."""

    #: Only whole numbers have a chance
    is_discrete = False
    #: It is about squares, so that a difference to both sides is a large value
    is_squared = False
    #: The values that it can have
    low, high = -INFINITY, INFINITY

    def __init__(self, name, mean, sd):
        self.name = name
        #: The average of endlessly many values, and their standard deviation. None when there is none
        self.mean, self.sd = mean, sd
        #: Quantiles that were asked for. To find one takes many steps, and a picture asks for the same ones again and again
        self._found = {}

    def __repr__(self):
        return self.name

    def pdf(self, x):
        """The density at x. For whole numbers it is their chance."""
        with _quiet():
            values = _values(x)
            return _like(x, np.where(np.isnan(values), np.nan, np.where(np.isinf(values), 0, self._pdf(values))))

    def cdf(self, x):
        """The chance of x or less."""
        with _quiet():
            return _like(x, self._chances(_values(x))[0])

    def sf(self, x):
        """The chance of more than x. Exact also when it is very small."""
        with _quiet():
            return _like(x, self._chances(_values(x))[1])

    def _chances(self, values):
        return [np.where(np.isnan(values), np.nan, part) for part in self._parts(values)]

    def ppf(self, chance):
        """The value that a random number does not exceed with this chance."""
        chances = _values(chance)
        if not ((chances >= 0) & (chances <= 1)).all():
            raise ValueError("ppf() needs a chance from 0 to 1")
        with _quiet():
            return self._quantile(chance, chances, False)

    def isf(self, chance):
        """The value that a random number exceeds with this chance."""
        chances = _values(chance)
        if not ((chances >= 0) & (chances <= 1)).all():
            raise ValueError("isf() needs a chance from 0 to 1")
        with _quiet():
            return self._quantile(chance, chances, True)

    def _quantile(self, chance, chances, is_above):
        if chances.ndim > 0:
            return _like(chance, self._ppf(chances, is_above))
        key = (float(chances), is_above)
        if key not in self._found:
            self._found[key] = _like(chance, self._ppf(chances, is_above))
        return self._found[key]

    def sample(self, size, seed=0):
        """Random numbers. The same seed gives the same ones, on every computer."""
        return self._sample(generator(seed), size)

    def _ppf(self, chances, is_above=False):
        """From the smaller part, so that the ends keep their digits."""
        flat = np.atleast_1d(chances)
        if self.is_discrete:
            return self._whole_ppf(flat, is_above)
        low, high = np.full(flat.shape, max(self.low, -1e300)), np.full(flat.shape, min(self.high, 1e300))
        # The logarithm of a chance is nearly straight where the chance itself is almost flat
        wanted = np.log(flat)

        def measure(x):
            part = self._parts(x)[1 if is_above else 0]
            gap = np.log(part) - wanted
            return np.where(np.isnan(gap), 0, -gap if is_above else gap), self._pdf(x) / part

        found = solve(low, high, np.full(flat.shape, 1.0 if self.mean is None else self.mean), measure)
        first, last = (flat == 1, flat == 0) if is_above else (flat == 0, flat == 1)
        return np.where(first, self.low, np.where(last, self.high, found))

    def _whole_ppf(self, flat, is_above):
        low, high = np.full(flat.shape, self.low - 1.0), np.full(flat.shape, min(self.high, 4.0 * MOST_COUNT))
        while (high - low > 1).any():
            middle = np.floor((low + high) / 2)
            # A little less, because a sum of chances rounds
            is_before = self._parts(middle)[1] > flat * (1 + 1e-13) if is_above else self._parts(middle)[0] < flat * (1 - 1e-13)
            low, high = np.where(is_before, middle, low), np.where(is_before, high, middle)
        return high


def _quiet():
    """Numbers far outside are too large or too small for a computer, and the limit is the right answer."""
    return np.errstate(all="ignore")


def _values(x):
    try:
        return np.asarray(x, dtype=float)
    except (TypeError, ValueError):
        raise TypeError(f"A distribution needs numbers, not {str(x)[:40]!r}") from None


def _like(x, result):
    """A number for a number, and an array for a list."""
    return float(np.ravel(result)[0]) if np.ndim(x) == 0 else np.reshape(result, np.shape(x))


def generator(seed):
    """The source of random numbers for a seed."""
    return np.random.default_rng(whole(seed, "seed", 0, 2**32 - 1))


class _Normal(Distribution):
    def _pdf(self, x):
        return np.exp(-(((x - self.mean) / self.sd) ** 2) / 2) / (self.sd * math.sqrt(2 * math.pi))

    def _parts(self, x):
        z = (x - self.mean) / self.sd
        return normal_above(-z), normal_above(z)

    def _sample(self, random, size):
        return random.normal(self.mean, self.sd, size)


class _T(Distribution):
    def __init__(self, name, df):
        super().__init__(name, 0.0 if df > 1 else None, math.sqrt(df / (df - 2)) if df > 2 else None)
        self.df = df

    def _pdf(self, x):
        df = self.df
        front = math.exp(math.lgamma((df + 1) / 2) - math.lgamma(df / 2)) / math.sqrt(df * math.pi) if df < 1e6 else 1 / math.sqrt(2 * math.pi)
        return front * np.exp(-(df + 1) / 2 * np.log1p(x**2 / df))

    def _parts(self, x):
        x = np.atleast_1d(x)
        square = x**2
        part = np.where(np.isinf(square), 1.0, square / (self.df + square))
        rest = np.where(np.isinf(square), 0.0, self.df / (self.df + square))
        outside = beta_parts_of(0.5, self.df / 2, part, rest)[1] / 2
        return np.where(x < 0, outside, 1 - outside), np.where(x < 0, 1 - outside, outside)

    def _sample(self, random, size):
        return random.standard_t(self.df, size)


class _Cauchy(Distribution):
    def __init__(self, name, center, scale):
        super().__init__(name, None, None)
        self.center, self.scale = center, scale

    def _pdf(self, x):
        return 1 / (math.pi * self.scale * (1 + ((x - self.center) / self.scale) ** 2))

    def _parts(self, x):
        z = (x - self.center) / self.scale
        # `arctan2` keeps the digits of a small chance
        return np.arctan2(1, -z) / math.pi, np.arctan2(1, z) / math.pi

    def _sample(self, random, size):
        return self.center + self.scale * random.standard_cauchy(size)


class _Uniform(Distribution):
    def __init__(self, name, low, high):
        super().__init__(name, (low + high) / 2, (high - low) / math.sqrt(12))
        self.low, self.high = low, high

    def _pdf(self, x):
        return np.where((x >= self.low) & (x <= self.high), 1 / (self.high - self.low), 0.0)

    def _parts(self, x):
        size = self.high - self.low
        return np.clip((x - self.low) / size, 0, 1), np.clip((self.high - x) / size, 0, 1)

    def _sample(self, random, size):
        return random.uniform(self.low, self.high, size)


class _Gamma(Distribution):
    low = 0.0

    def __init__(self, name, shape, scale):
        super().__init__(name, shape * scale, math.sqrt(shape) * scale)
        self.shape, self.scale = shape, scale

    def _pdf(self, x):
        x = np.atleast_1d(x / self.scale)
        result = np.zeros(x.shape)
        inside = x > 0
        result[inside] = np.exp((self.shape - 1) * np.log(x[inside]) - x[inside] - math.lgamma(self.shape)) / self.scale
        result[x == 0] = INFINITY if self.shape < 1 else 1 / self.scale if self.shape == 1 else 0
        return result

    def _parts(self, x):
        return gamma_parts(self.shape, x / self.scale)

    def _sample(self, random, size):
        return random.gamma(self.shape, self.scale, size)


class _ChiSquared(_Gamma):
    is_squared = True

    def __init__(self, name, df):
        super().__init__(name, df / 2, 2.0)


class _F(Distribution):
    low = 0.0
    is_squared = True

    def __init__(self, name, above, below):
        mean = below / (below - 2) if below > 2 else None
        sd = mean * math.sqrt(2 * (above + below - 2) / (above * (below - 4))) if below > 4 else None
        super().__init__(name, mean, sd)
        self.above, self.below = above, below

    def _pdf(self, x):
        a, b = self.above, self.below
        x = np.atleast_1d(x)
        result = np.zeros(x.shape)
        inside = x > 0
        at = x[inside]
        front = math.lgamma((a + b) / 2) - math.lgamma(a / 2) - math.lgamma(b / 2)
        result[inside] = np.exp(front + a / 2 * math.log(a / b) + (a / 2 - 1) * np.log(at) - (a + b) / 2 * np.log1p(a * at / b))
        result[x == 0] = INFINITY if a < 2 else 1 if a == 2 else 0
        return result

    def _parts(self, x):
        x = np.atleast_1d(np.maximum(x, 0))
        weighted = self.above * x
        part = np.where(np.isinf(weighted), 1.0, weighted / (weighted + self.below))
        rest = np.where(np.isinf(weighted), 0.0, self.below / (weighted + self.below))
        return beta_parts_of(self.above / 2, self.below / 2, part, rest)

    def _sample(self, random, size):
        return random.f(self.above, self.below, size)


class _Beta(Distribution):
    low, high = 0.0, 1.0

    def __init__(self, name, a, b):
        super().__init__(name, a / (a + b), math.sqrt(a * b / (a + b + 1)) / (a + b))
        self.a, self.b = a, b

    def _pdf(self, x):
        a, b = self.a, self.b
        x = np.atleast_1d(x)
        result = np.zeros(x.shape)
        inside = (x > 0) & (x < 1)
        front = math.lgamma(a + b) - math.lgamma(a) - math.lgamma(b)
        result[inside] = np.exp(front + (a - 1) * np.log(x[inside]) + (b - 1) * np.log1p(-x[inside]))
        for end, own, other in ((0, a, b), (1, b, a)):
            result[x == end] = INFINITY if own < 1 else other if own == 1 else 0
        return result

    def _parts(self, x):
        return beta_parts(self.a, self.b, np.clip(x, 0, 1))

    def _sample(self, random, size):
        return random.beta(self.a, self.b, size)

    def after(self, successes, failures):
        """What one believes about a chance after some tries, when this is the belief before."""
        a, b = self.a + successes, self.b + failures
        return _Beta(f"Beta({text(a)}, {text(b)})", a, b)


class _Lognormal(Distribution):
    low = 0.0

    def __init__(self, name, center, spread):
        mean = math.exp(center + spread**2 / 2)
        super().__init__(name, mean, mean * math.sqrt(math.expm1(spread**2)))
        self.log = _Normal(name, center, spread)

    def _pdf(self, x):
        x = np.atleast_1d(x)
        result = np.zeros(x.shape)
        inside = x > 0
        result[inside] = self.log._pdf(np.log(x[inside])) / x[inside]
        return result

    def _parts(self, x):
        return self.log._parts(np.log(np.maximum(x, 0)))

    def _sample(self, random, size):
        return np.exp(self.log._sample(random, size))


class _Count(Distribution):
    """Of whole numbers from 0."""

    is_discrete = True
    low = 0.0

    def _pdf(self, x):
        x = np.atleast_1d(x)
        result = np.zeros(x.shape)
        inside = (x >= self.low) & (x <= self.high) & (x == np.floor(x)) & np.isfinite(x)
        result[inside] = self._chance(x[inside])
        return result

    def _parts(self, x):
        x = np.atleast_1d(np.floor(x))
        below, above = np.zeros(x.shape), np.ones(x.shape)
        ended = x >= self.high
        below[ended], above[ended] = 1, 0
        inside = (x >= 0) & ~ended
        below[inside], above[inside] = self._sums(x[inside])
        return below, above


class _Binomial(_Count):
    def __init__(self, name, n, p):
        super().__init__(name, n * p, math.sqrt(n * p * (1 - p)))
        self.n, self.p, self.high = n, p, float(n)

    def _chance(self, k):
        n, p = self.n, self.p
        if p in (0, 1):
            return np.where(k == n * p, 1.0, 0.0)
        return np.exp(math.lgamma(n + 1) - log_gamma(k + 1) - log_gamma(n - k + 1) + k * math.log(p) + (n - k) * math.log1p(-p))

    def _sums(self, k):
        above, below = beta_parts_of(k + 1, self.n - k, np.full(k.shape, float(self.p)), np.full(k.shape, 1.0 - self.p))
        return below, above

    def _sample(self, random, size):
        return random.binomial(self.n, self.p, size).astype(float)


class _Poisson(_Count):
    def __init__(self, name, mean):
        super().__init__(name, mean, math.sqrt(mean))

    def _chance(self, k):
        return np.exp(k * math.log(self.mean) - self.mean - log_gamma(k + 1))

    def _sums(self, k):
        parts = [gamma_parts(one + 1, self.mean) for one in k]
        return np.array([above[0] for _, above in parts]), np.array([below[0] for below, _ in parts])

    def _sample(self, random, size):
        return random.poisson(self.mean, size).astype(float)


def _chance_of(value, name):
    result = _check.number(value, name)
    if not 0 <= result <= 1:
        raise ValueError(f"{name} must be from 0 to 1, not {value}")
    return result


def _make_uniform(name, low, high):
    if not low < high:
        raise ValueError("distribution('uniform') must have its lower end first")
    return _Uniform(name, low, high)


def _shape(value, name):
    result = positive(value, name)
    if result > MOST_SHAPE:
        raise ValueError(f"{name} must be at most {MOST_SHAPE:,}, not {value}")
    return result


def _tries(value, name):
    return whole(value, name, 1, MOST_COUNT)


def _mean_count(value, name):
    result = positive(value, name)
    if result > MOST_COUNT:
        raise ValueError(f"{name} must be at most {MOST_COUNT:,}, not {value}")
    return result


#: For each name: how it is written, what makes it, and its numbers with their checks and what they are without the user
_KINDS = {
    "normal": ("Normal", _Normal, (("mean", _check.number, 0), ("standard deviation", positive, 1))),
    "t": ("t", _T, (("degrees of freedom", _shape, None),)),
    "chi2": ("Chi-squared", _ChiSquared, (("degrees of freedom", _shape, None),)),
    "f": ("F", _F, (("degrees of freedom above", _shape, None), ("degrees of freedom below", _shape, None))),
    "uniform": ("Uniform", _make_uniform, (("lower end", _check.number, 0), ("upper end", _check.number, 1))),
    "exponential": ("Exponential", lambda name, mean: _Gamma(name, 1.0, mean), (("mean", positive, 1),)),
    "gamma": ("Gamma", _Gamma, (("shape", _shape, None), ("scale", positive, 1))),
    "beta": ("Beta", _Beta, (("first shape", _shape, None), ("second shape", _shape, None))),
    "cauchy": ("Cauchy", _Cauchy, (("middle", _check.number, 0), ("scale", positive, 1))),
    "lognormal": ("Lognormal", _Lognormal, (("mean of the logarithm", _check.number, 0), ("standard deviation of the logarithm", positive, 1))),
    "binomial": ("Binomial", _Binomial, (("count of tries", _tries, None), ("chance", _chance_of, 0.5))),
    "poisson": ("Poisson", _Poisson, (("mean", _mean_count, None),)),
}  # fmt: skip


def make(name, given):
    """The distribution with this name. `given` has its numbers, or None for those that the user left out."""
    if name not in _KINDS:
        raise ValueError(f"There is no distribution {str(name)[:40]!r}. There are {', '.join(_KINDS)}")
    title, create, wanted = _KINDS[name]
    if any(value is not None for value in given[len(wanted) :]):
        raise ValueError(f"distribution({name!r}) has only {'one number' if len(wanted) == 1 else 'two numbers'}: the {wanted[0][0]}")
    values = []
    for value, (meaning, check, standard) in zip(given, wanted):
        if value is None and standard is None:
            raise TypeError(f"distribution({name!r}) needs its {meaning}")
        values.append(check(standard if value is None else value, f"distribution({name!r}) {meaning}"))
    return create(f"{title}({', '.join(map(text, values))})", *map(float, values)) if name != "binomial" else create(
        f"{title}({', '.join(map(text, values))})", values[0], float(values[1])
    )
