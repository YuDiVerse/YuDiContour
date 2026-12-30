"""Drawing functions for statistics. All chance comes from a seed, so everybody sees the same sample."""

import math
from functools import lru_cache

import numpy as np

from . import _bent, _check
from ._check import whole
from ._columns import complete, is_constant, numbers, show_legend
from ._distributions import INFINITY, Distribution, make
from ._evaluate import Values
from ._shapes import AMBER, BLUE, GREEN, GREY, RED, VIOLET, Drawing, faint, text

#: The most random numbers of one call, and the most samples
MOST_NUMBERS, MOST_SAMPLES = 5_000_000, 20_000
#: Chances that are too small to see. The curve of a distribution is drawn between them
UNSEEN = 1e-5
#: For the scale that the Cauchy distribution has instead of a standard deviation: the picture goes so far
CAUCHY_REACH = 10


def distribution(name, first=None, second=None):
    """Give a distribution of random numbers: 'normal', 't', 'chi2', 'f', 'uniform', 'exponential', 'gamma', 'beta', 'cauchy', 'lognormal', 'binomial' or 'poisson'.

    It has the functions pdf(x) for the density, cdf(x) for the chance of x or less, sf(x) for the chance of more than x,
    ppf(chance) for the value with this chance below it, and sample(size, seed). It also has a mean and an sd, which are
    None when there is none, such as for 'cauchy'.

    name: Which distribution it is.
    first: The mean of 'normal', 'exponential' and 'poisson', and of the logarithm for 'lognormal', the degrees of freedom of 't', 'chi2' and 'f', the lower end of 'uniform', the shape of 'gamma' and 'beta', the middle of 'cauchy', or the count of tries of 'binomial'.
    second: The standard deviation of 'normal' and of the logarithm for 'lognormal', the second degrees of freedom of 'f', the upper end of 'uniform', the scale of 'gamma' and 'cauchy', the second shape of 'beta', or the chance of 'binomial'.

    >>> draw_distribution(distribution('normal', 1, 2), low=0, high=3)
    """
    return make(name, [first, second])


def _distribution(value, function):
    if not isinstance(value, Distribution):
        raise TypeError(f"{function}() needs a distribution, such as distribution('normal', 0, 1), not {str(value)[:40]!r}")
    return value


def _seen(given):
    """Between which numbers a distribution is worth a look."""
    if given.name.startswith("Cauchy"):
        return given.center - CAUCHY_REACH * given.scale, given.center + CAUCHY_REACH * given.scale
    low, high = given.ppf(UNSEEN), given.isf(UNSEEN)
    if given.mean is not None and given.sd:
        # The tails of some distributions are very long, and nothing could be seen of the rest
        low, high = max(low, given.mean - 8 * given.sd), min(high, given.mean + 8 * given.sd)
    if given.low > -INFINITY and low - given.low < (high - low) / 4:
        low = given.low
    if given.high < INFINITY and given.high - high < (high - low) / 4:
        high = given.high
    return low, high


def _curve(drawing, given, colour, name):
    """The density as a curve, or the chances as lines with a point."""
    low, high = _seen(given)
    if given.is_discrete:
        at = np.arange(math.floor(low), math.ceil(high) + 1.0)
        heights = given.pdf(at)
        drawing.segments(np.column_stack([at, np.zeros(len(at))]), np.column_stack([at, heights]), colour)
        drawing.dots(np.column_stack([at, heights]), colour, 6.0)
    else:
        drawing.plot({"type": "graph", "x": [low, high], "color": colour}, Values(given.pdf, 1, 1, name), name)


def _shade(drawing, given, low, high, colour):
    """Fills the area of the chance between two values, or paints a bar around their lines."""
    start, end = _seen(given)
    # A density can be endless at its ends, and the area is not
    first, last = max(low, given.ppf(1e-7)), min(high, given.isf(1e-7))
    if given.is_discrete:
        at = np.arange(math.ceil(max(low, math.floor(start))), math.floor(min(high, math.ceil(end))) + 1.0)
        if len(at):
            heights = given.pdf(at)
            corners = [[[x - 0.4, 0], [x + 0.4, 0], [x + 0.4, y], [x - 0.4, y]] for x, y in zip(at, heights)]
            drawing.areas(corners, colour)
        return
    if first < last:
        # Many corners where the curve can be seen, and others nearer and nearer to both ends, for long tails and for heights without a limit
        chances = np.geomspace(1e-7, 0.5, 120)
        at = np.unique(np.clip(np.concatenate([_bent.steps([start, end], 400, "x", "draw_distribution"), given.ppf(chances), given.isf(chances)]), first, last))
        drawing.areas([np.column_stack([np.concatenate([at, at[::-1]]), np.concatenate([given.pdf(at), np.zeros(len(at))])])], colour)


def _chance_text(value):
    """A chance that is never rounded to 0 or to 1."""
    if 0 < value < 0.0001:
        return "< 0.0001"
    if 0.9999 < value < 1:
        return "> 0.9999"
    return f"= {value:.4f}".rstrip("0").rstrip(".") if 0 < value < 1 else f"= {value:.0f}"


def draw_distribution(given, low=None, high=None, color=None):
    """Draw how likely the values of a distribution are, and shade the chance of a range. Gives this chance.

    For a curve the chance is the area below it, and the height is a density, which can be more than 1. The chances of
    whole numbers are lines, and their heights are the chances. Both ends of the range belong to it.

    given: What distribution() gives.
    low: Where the range starts. Without it, there is no lower end.
    high: Where the range ends. Without it, there is no upper end.
    color: Such as '#00ff00', or '#00ff0080' for a transparent one.

    >>> draw_distribution(distribution('normal'), low=-1, high=1)
    >>> draw_distribution(distribution('binomial', 10, 0.5), low=8)
    """
    name = "draw_distribution"
    found = _distribution(given, name)
    start = -INFINITY if low is None else _check.number(low, f"{name}() low")
    end = INFINITY if high is None else _check.number(high, f"{name}() high")
    if start > end:
        raise ValueError(f"{name}() low must not be more than high")
    colour = _check.colour(color, BLUE)
    drawing = Drawing(f"Distribution {found}", name)
    chance = 1.0
    if low is not None or high is not None:
        chance = _between(found, start, end)
        _shade(drawing, found, start, end, faint(colour, "50"))
    _curve(drawing, found, colour, name)
    if chance != 1 or low is not None or high is not None:
        condition = f"X ≥ {text(start)}" if high is None else f"X ≤ {text(end)}" if low is None else f"{text(start)} ≤ X ≤ {text(end)}"
        show_legend(drawing, str(found), [(f"P({condition}) {_chance_text(chance)}", colour[:7])])
    return chance


def _between(given, low, high):
    """The chance of a value from `low` to `high`, both with it. From the nearer tail, where the difference keeps its digits."""
    below = math.ceil(low) - 1 if given.is_discrete and low > -INFINITY else low
    if given.cdf(below) > 0.5:
        return max(0.0, given.sf(below) - given.sf(high))
    return max(0.0, given.cdf(high) - given.cdf(below))


def draw_means(given, size, count=1000, seed=0, bins=40):
    """Draw how the means of many samples are spread. Gives the means.

    Each sample has some random numbers, and the bars show where the means of the samples are. The curve is what the
    central limit theorem says: a normal distribution with the standard deviation of one value, divided by the root of
    the size. It is about means and not about the values, and it needs a finite variance. The Cauchy distribution has
    none, so its curve is the Cauchy distribution itself: the mean of a sample is spread as widely as one value.

    given: What distribution() gives.
    size: How many values each sample has.
    count: How many samples there are.
    seed: A whole number. The same one gives the same samples.
    bins: How many bars there are.

    >>> draw_means(distribution('exponential', 1), size=30)
    """
    name = "draw_means"
    found = _distribution(given, name)
    many = whole(size, f"{name}() size", 1, 100_000)
    samples = whole(count, f"{name}() count", 10, MOST_SAMPLES)
    if many * samples > MOST_NUMBERS:
        raise ValueError(f"{name}() can use at most {MOST_NUMBERS:,} random numbers, not {many * samples:,}. Use a smaller size or count")
    parts = whole(bins, f"{name}() bins", 2, 200)
    means = found.sample((samples, many), seed).mean(axis=1)
    is_cauchy = found.name.startswith("Cauchy")
    if found.sd:
        expected = make("normal", [found.mean, found.sd / math.sqrt(many)])
        low, high = found.mean - 4.5 * expected.sd, found.mean + 4.5 * expected.sd
    elif is_cauchy:
        expected = found
        low, high = _seen(found)
    else:
        expected = None
        first, middle, last = np.percentile(means, [25, 50, 75])
        low, high = middle - 6 * (last - first), middle + 6 * (last - first)
    if not low < high:
        raise ValueError(f"{name}() has nothing to show, because all values are the same")
    drawing = Drawing(f"Means of {samples:,} samples with {many:,} {'value' if many == 1 else 'values'} from {found}", name)
    heights, borders = np.histogram(means, parts, (low, high))
    outside = samples - int(heights.sum())
    # The means outside count too, so that the bars fit to the curve
    dense = heights / (samples * np.diff(borders))
    corners = [[[a, 0], [b, 0], [b, y], [a, y]] for a, b, y in zip(borders[:-1], borders[1:], dense) if y > 0]
    drawing.areas(corners, faint(BLUE, "70"))
    drawing.lines([[*bar, bar[0]] for bar in corners], BLUE)
    entries = [(f"means of samples with n = {many:,}", BLUE, "square")]
    if expected is not None:
        at = _bent.steps([low, high], 400, "x", "draw_means")
        drawing.lines([np.column_stack([at, expected.pdf(at)])], AMBER)
        entries.append((f"{expected}, as for a single value" if is_cauchy else f"normal, SD = {text(expected.sd)}", AMBER))
    else:
        entries.append(("the variance is not finite: no normal curve", GREY))
    if outside:
        entries.append((f"{outside:,} of {samples:,} means lie outside", GREY, "cross"))
    show_legend(drawing, str(found), entries)
    return means


def draw_intervals(given, size, count=50, level=0.95, seed=0):
    """Draw a confidence interval for the mean from each of many samples. Gives how many of them contain the true mean.

    The level says how many of all intervals that are built this way contain the true mean in the long run. It is not
    the chance that one interval, which is already there, contains it: that one does or does not. The intervals use the
    t distribution, which is exact when the values are normal. The first sample is at y = 1.

    given: What distribution() gives. In real life nobody knows it, and here it is known to check the intervals.
    size: How many values each sample has, at least 2.
    count: How many samples there are.
    level: Such as 0.95 for 95%.
    seed: A whole number. The same one gives the same samples.

    >>> draw_intervals(distribution('normal', 5, 2), size=10, count=20)
    """
    name = "draw_intervals"
    found = _distribution(given, name)
    if found.mean is None:
        raise ValueError(f"{name}() needs a distribution with a mean, and {found} has none")
    many = whole(size, f"{name}() size", 2, 10_000)
    samples = whole(count, f"{name}() count", 1, 1_000)
    sure = _level(level, name)
    values = found.sample((samples, many), seed)
    middles = values.mean(axis=1)
    reach = _reach_of_t(many - 1, sure) * values.std(axis=1, ddof=1) / math.sqrt(many)
    low, high = middles - reach, middles + reach
    contains = (low <= found.mean) & (found.mean <= high)
    drawing = Drawing(f"{samples} confidence intervals of {_percent(sure)} from samples with {many:,} values", name)
    at = np.arange(1.0, samples + 1)
    drawing.segments([[found.mean, 0]], [[found.mean, samples + 1]], GREEN)
    entries = [(f"true mean {text(found.mean)}", GREEN, "square")]
    for own, colour, sign, words in ((contains, BLUE, "circle", "contain it"), (~contains, RED, "cross", "miss it")):
        drawing.segments(np.column_stack([low, at])[own], np.column_stack([high, at])[own], colour)
        if own.any():
            drawing.add({"type": "points", "dimension": 2, "size": 7.0, "color": colour, "sign": sign}, points=np.column_stack([middles, at])[own].ravel())
        entries.append((f"{own.sum()} of {samples} {words}", colour, sign))
    show_legend(drawing, f"{_percent(sure)} intervals, n = {many:,}", entries)
    return int(contains.sum())


@lru_cache(maxsize=64)
def _reach_of_t(df, level):
    """How many standard errors an interval reaches to each side. The states of an animation all need the same one."""
    return make("t", [df, None]).isf((1 - level) / 2)


def _level(value, name):
    result = _check.number(value, f"{name}() level")
    if not 0 < result < 1:
        raise ValueError(f"{name}() level must be more than 0 and less than 1, such as 0.95, not {value}")
    return result


def _percent(level):
    return f"{100 * level:.4g}%"


def draw_p_value(statistic, given, side=None, color=None):
    """Shade the p-value of a test below the curve of its distribution. Gives the p-value.

    It is the chance of a result that is at least as extreme as this one, if the null hypothesis is true. It is not the
    chance that the null hypothesis is true.

    statistic: The result of the test, such as the t of t_test().
    given: The distribution of the statistic when the null hypothesis is true.
    side: Which results are extreme: 'both', 'right' for large ones or 'left' for small ones. Without it, 'right' for 'chi2' and 'f', whose tests only find large results unlikely, and 'both' for all others.
    color: Such as '#00ff00', or '#00ff0080' for a transparent one.

    >>> draw_p_value(2.1, distribution('t', 18))
    """
    name = "draw_p_value"
    found = _distribution(given, name)
    at = _check.number(statistic, f"{name}() statistic")
    if side is None:
        side = "right" if found.is_squared else "both"
    if found.is_discrete and not (at == round(at) and found.low <= at <= found.high):
        raise ValueError(f"{name}() statistic must be a count that {found} can have, not {text(at)}")
    if side not in ("both", "left", "right"):
        raise ValueError(f"{name}() side must be 'both', 'left' or 'right', not {str(side)[:40]!r}")
    colour = _check.colour(color, RED)
    p, tails = _p_value(found, at, side)
    drawing = Drawing(f"p-value {_chance_text(p).removeprefix('= ')} for {found}", name)
    for low, high in tails:
        _shade(drawing, found, low, high, faint(colour, "80"))
    _curve(drawing, found, BLUE, name)
    places = np.linspace(*_seen(found), 201)[1:-1]
    heights = found.pdf(np.round(places) if found.is_discrete else places)
    drawing.segments([[at, 0]], [[at, 0.6 * heights.max()]], colour[:7])
    show_legend(drawing, f"If the null hypothesis is true: {found}"[:60], [(f"result {text(at)}", colour[:7]), (f"p {_chance_text(p)}", colour[:7], "square")])
    return p


def _p_value(given, at, side):
    """The chance, and the ranges that it belongs to."""
    below = given.cdf(at)
    above = given.sf(math.ceil(at) - 1) if given.is_discrete else given.sf(at)
    if side == "right":
        return above, [(at, INFINITY)]
    if side == "left":
        return below, [(-INFINITY, at)]
    if given.is_discrete:
        return _rare(given, at)
    p = min(1.0, 2 * min(below, above))
    # The other tail begins where it has the same chance
    return p, [(-INFINITY, at), (given.isf(below), INFINITY)] if below < above else [(-INFINITY, given.ppf(above)), (at, INFINITY)]


def _rare(given, at):
    """All counts that are at most as likely as this one, as in an exact test."""
    end = given.high if given.high < INFINITY else given.isf(1e-15) + 1
    counts = np.arange(0.0, end + 1)
    common = counts[given.pdf(counts) > given.pdf(at) * (1 + 1e-7)]
    if len(common) == 0:
        return 1.0, [(-INFINITY, INFINITY)]
    # Behind the end the chances only become smaller, so every count before this one is more likely
    first, last = common[0], at - 1 if at > end else common[-1]
    return min(1.0, given.cdf(first - 1) + given.sf(last)), [(-INFINITY, first - 1), (last + 1, INFINITY)]


class Test:
    """What a t test found."""

    def __init__(self, statistic, df, difference):
        self.statistic, self.df, self.difference = statistic, df, difference
        #: For a difference to both sides
        self.p = _p_value(make("t", [df, None]), statistic, "both")[0]

    def __repr__(self):
        return f"t = {text(self.statistic)}, df = {text(self.df)}, p {_chance_text(self.p)}"


def t_test(a, b=None, mean=0):
    """Test whether the means of two groups differ, or the mean of one group from a number. Gives t, the degrees of freedom and p.

    The result has a statistic, a df, a p for both sides and the difference of the means. The groups may have different
    variances (the test of Welch). Every value must come from another measurement that does not depend on the others,
    and the values must be normal or many.

    a: The numbers of the first group.
    b: The numbers of the second group. Without it, the mean of the first one is compared with a number.
    mean: This number.

    >>> draw_p_value(t_test([5, 6, 7, 6], [7, 8, 9, 8]).statistic, distribution('t', 6))
    """
    (first,), _ = complete("t_test", least=2, a=a)
    parts = [(_square_error(first), len(first) - 1)]
    difference = float(first.mean()) - (_check.number(mean, "t_test() mean") if b is None else 0.0)
    if b is not None:
        (second,), _ = complete("t_test", least=2, b=b)
        difference -= float(second.mean())
        parts.append((_square_error(second), len(second) - 1))
    error = sum(part for part, _ in parts)
    if error == 0:
        raise ValueError("t_test() needs values that differ from each other")
    df = error**2 / sum(part**2 / count for part, count in parts)
    return Test(difference / math.sqrt(error), float(df), difference)


def _square_error(values):
    """The square of the standard error of the mean."""
    return 0.0 if is_constant(values) else float(values.var(ddof=1)) / len(values)


def correlation(x, y):
    """Give the correlation of two lists of numbers, from -1 to 1. It says how well a straight line that goes up or down describes the points.

    A correlation of 0 can still have a clear curve, and one point far away can change it completely. So look at the
    points too. It says nothing about a cause.

    x: The first number of each row.
    y: The second number of each row.

    >>> scatter([1, 2, 3], [2, 4, 5], title=f'r = {correlation([1, 2, 3], [2, 4, 5]):.2f}')
    """
    (across, up), _ = complete("correlation", least=2, x=x, y=y)
    if is_constant(across) or is_constant(up):
        raise ValueError("correlation() needs numbers that differ from each other in both lists")
    a, b = across - across.mean(), up - up.mean()
    return float(np.clip(a @ b / (math.sqrt(a @ a) * math.sqrt(b @ b)), -1, 1))


class Line:
    """The line of `draw_regression`, and how sure it is."""

    def __init__(self, x, y, level):
        if is_constant(x):
            raise ValueError("draw_regression() needs different values for x")
        self.count = len(x)
        self.middle = float(x.mean())
        across = x - self.middle
        self._square = float(across @ across)
        self._height = float(y[0] if is_constant(y) else y.mean())
        self.slope = 0.0 if is_constant(y) else float(across @ (y - self._height) / self._square)
        self.intercept = self._height - self.slope * self.middle
        self.residuals = y - self.predict(x)
        #: The standard deviation of the points around the line. Two numbers of the line are taken from the data
        self.sd = math.sqrt(float(self.residuals @ self.residuals) / (self.count - 2))
        self.slope_error = self.sd / math.sqrt(self._square)
        self.level = level
        self._times = make("t", [self.count - 2, None]).isf((1 - level) / 2)
        self.slope_interval = [self.slope - self._times * self.slope_error, self.slope + self._times * self.slope_error]
        total = 0.0 if is_constant(y) else float(((y - self._height) ** 2).sum())
        #: The part of the variance of y that the line explains
        self.r2 = 1 - float(self.residuals @ self.residuals) / total if total > 0 else 0.0

    def __repr__(self):
        return f"y = {text(self.slope)}·x {'+' if self.intercept >= 0 else '−'} {text(abs(self.intercept))}"

    def predict(self, x):
        return self._height + self.slope * (np.asarray(x, dtype=float) - self.middle)

    def reach(self, x, is_new=False):
        """How far the mean, or a new point, can be from the line."""
        part = 1 / self.count + (np.asarray(x, dtype=float) - self.middle) ** 2 / self._square
        return self._times * self.sd * np.sqrt(part + is_new)


def draw_regression(x, y, level=0.95, bands=True, residuals=True, color=None):
    """Draw the line that fits the points best, how far each point is from it, and how sure the line is. Gives the line.

    The narrow band is for the mean of y at each x. The wide one is for a single new point, which also has its own
    chance. Both are right only when the points lie around a straight line, with normal noise that is equally large
    everywhere, and do not depend on each other. So look at the residuals, which is what the result has under this name: a pattern in them says that the line is wrong.
    The result also has a slope, an intercept, an r2, an sd, a slope_error, a slope_interval and predict(x).

    x: The first number of each point.
    y: The second number of each point, which the line predicts.
    level: How sure the bands are, such as 0.95.
    bands: False leaves them out.
    residuals: False leaves out the distances to the line.
    color: The color of the line, such as '#00ff00'.

    >>> draw_regression([1, 2, 3, 4, 5], [1.2, 1.9, 3.4, 3.8, 5.3])
    """
    (across, up), _ = complete("draw_regression", least=3, x=x, y=y)
    sure = _level(level, "draw_regression")
    line = Line(across, up, sure)
    colour = _check.colour(color, AMBER)
    drawing = Drawing(f"Line {line} through {line.count:,} points")
    at = _bent.steps([across.min(), across.max()], 100, "x", "draw_regression")
    heights = line.predict(at)
    entries = [(str(line), colour[:7])]
    if bands:
        for is_new, shade, words in ((True, VIOLET, "a new point"), (False, BLUE, "the mean of y")):
            reach = line.reach(at, is_new)
            drawing.areas([np.column_stack([np.concatenate([at, at[::-1]]), np.concatenate([heights - reach, (heights + reach)[::-1]])])], faint(shade, "28" if is_new else "50"))
            drawing.lines([np.column_stack([at, heights + side * reach]) for side in (-1, 1)], faint(shade, "a0"))
            entries.append((f"{_percent(sure)} for {words}", shade, "square"))
    if residuals:
        drawing.segments(np.column_stack([across, line.predict(across)]), np.column_stack([across, up]), faint(RED, "90"))
        entries.append(("residuals", RED, "diamond"))
    drawing.lines([[[at[0], heights[0]], [at[-1], heights[-1]]]], colour)
    show_legend(drawing, "", entries)
    return line


def draw_bayes(successes, failures, first=1, second=1, level=0.95):
    """Draw what one believes about a chance before and after some tries. Gives the distribution after them.

    The belief before is Beta(first, second), and it must be said, because another one gives another result. Beta(1, 1)
    says that every chance is equally likely. The likelihood is how likely the tries are for each chance, drawn with an
    area of 1. The belief after is Beta(first + successes, second + failures). The shaded range has the chance with the
    given level, if the belief before is right.

    successes: How many tries had the result that is counted.
    failures: How many tries did not.
    first: The first shape of the belief before. It works like this many successes.
    second: The second shape. It works like this many failures.
    level: How much of the belief after is shaded.

    >>> draw_bayes(7, 3)
    """
    name = "draw_bayes"
    wins, losses = whole(successes, f"{name}() successes", 0, 1_000_000), whole(failures, f"{name}() failures", 0, 1_000_000)
    before = make("beta", [first, second])
    after, likely = before.after(wins, losses), make("beta", [1, 1]).after(wins, losses)
    sure = _level(level, name)
    drawing = Drawing(f"Belief about a chance after {wins:,} successes and {losses:,} failures", name)
    low, high = after.ppf((1 - sure) / 2), after.isf((1 - sure) / 2)
    _shade(drawing, after, low, high, faint(BLUE, "40"))
    entries = []
    for given, colour, words in ((before, GREY, f"before: {before}"), (likely, AMBER, "likelihood of the tries, scaled"), (after, BLUE, f"after: {after}")):
        drawing.plot({"type": "graph", "x": [0.0, 1.0], "color": colour}, Values(given.pdf, 1, 1, name), name)
        entries.append((words, colour))
    entries.append((f"{_percent(sure)}: {low:.3f} to {high:.3f}", BLUE, "square"))
    show_legend(drawing, "Belief about the chance", entries)
    return after


def summary(values):
    """Give the count, the mean, the median, the standard deviation, the standard error of the mean, and the ends of a list of numbers.

    The standard deviation divides by n - 1, because the mean comes from the same data. It says how far the values are
    spread. The standard error says how far the mean usually is from the true one, and it gets smaller with more values.

    values: The measured numbers.

    >>> show_formula(rf"\\bar x = {summary([1, 2, 6])['mean']}", [1, 1])
    """
    measured = numbers(values, "summary() values")
    (found,), _ = complete("summary", values=measured)
    sd = float(found.std(ddof=1)) if len(found) > 1 else math.nan
    return {
        "count": len(found), "missing": len(measured) - len(found), "mean": float(found.mean()), "median": float(np.median(found)),
        "sd": sd, "se": sd / math.sqrt(len(found)), "min": float(found.min()), "max": float(found.max()),
    }  # fmt: skip
