"""Drawing functions for data science: directions, groups, steps downhill and small models that learn."""

import math

import numpy as np

from . import _check, _host
from ._check import positive, whole
from ._columns import PALETTE, SIGNS, bytes_of, complete, groups_of, is_constant, left_out, names, palette, short, show_legend, table
from ._distributions import generator
from ._evaluate import Values, function_of, values_at
from ._numbers import slopes
from ._shapes import AMBER, BLUE, GREY, RED, Drawing, faint, needs, shape, text

#: A model must learn within the seconds of a run
MOST_WORK = 400_000_000
MOST_STEPS = 20_000


def split_data(*lists, test=0.3, seed=0):
    """Divide rows at random into a part to learn from and a part to test with.

    A model is only tested by rows that it has not seen. Everything that is calculated from the data, such as a scale,
    must come from the first part alone. The result has both parts of the first list, then both parts of the second, and so on.

    lists: Lists with the same count of rows.
    test: The part of the rows to test with.
    seed: A whole number. The same one gives the same parts.

    >>> draw_points(split_data([[1, 1], [2, 3], [3, 2], [4, 4]], test=0.5)[0])
    """
    if not lists:
        raise TypeError("split_data() needs a list")
    count = len(lists[0])
    if any(len(one) != count for one in lists):
        raise ValueError(f"split_data() needs lists of the same length, not {', '.join(str(len(one)) for one in lists)}")
    part = _check.number(test, "split_data() test")
    tested = math.ceil(part * count)
    if not 0 < part < 1 or tested >= count:
        raise ValueError(f"split_data() test must leave rows in both parts, not {test} of {count} rows")
    order = generator(seed).permutation(count)
    result = []
    for one in lists:
        values = np.asarray(one)
        result += [values[order[tested:]], values[order[:tested]]]
    return result


class Components:
    """What `pca` found."""

    def __init__(self, values, standardize):
        same = np.array([is_constant(column) for column in values.T])
        if same.all():
            raise ValueError("pca() needs points that differ from each other")
        self.center = values.mean(axis=0)
        #: What each number is divided by
        self.scale = np.ones(values.shape[1])
        if standardize:
            if same.any():
                raise ValueError(f"pca() cannot standardize column {int(np.argmax(same)) + 1}, because all its values are the same")
            self.scale = values.std(axis=0, ddof=1)
        centered = np.where(same, 0, values - self.center) / self.scale
        _, sizes, rows = np.linalg.svd(centered, full_matrices=False)
        # A direction and its opposite are equally right. The largest number of each is positive, so that pictures do not jump
        signs = np.sign(rows[np.arange(len(rows)), np.abs(rows).argmax(axis=1)])
        #: One row for each direction, each with the length 1
        self.directions = rows * np.where(signs == 0, 1, signs)[:, None]
        self.variances = sizes**2 / (len(values) - 1)
        #: The part of the variance along each direction. Together they are 1
        self.shares = self.variances / self.variances.sum()
        self.scores = centered @ self.directions.T

    def __repr__(self):
        return "Shares of the variance: " + ", ".join(_percent(share) for share in self.shares[:5]) + (", …" if len(self.shares) > 5 else "")


def _percent(share):
    return f"{100 * share:.1f}%"


def pca(points, standardize=False):
    """Give the directions in which rows of numbers differ most (principal components).

    The result has directions, one in each row and at right angles to each other, the shares of the variance along them,
    and the scores: the coordinates of each row along the directions. scores[:, 0] and scores[:, 1] draw the best flat
    picture of the data. A large variance is not always what matters: the groups in the data can lie along another direction.

    points: Rows of numbers, one for each point. Rows with a missing value are left out.
    standardize: True divides every column by its standard deviation. Do that when the columns have different units, or the one whose numbers are spread most decides alone.

    >>> scatter(*pca([[1, 2, 0], [2, 4, 1], [3, 5, 1], [4, 9, 0]]).scores[:, :2].T)
    """
    values, _ = table(points, "pca", least=2)
    return Components(values, standardize)


def draw_pca(points, color=None):
    """Draw points and the directions in which they differ most. Gives what pca() gives.

    The arrows start at the mean. Each is twice the standard deviation along its direction long, and the legend says how
    much of the variance it has.

    points: Points with two or three numbers.
    color: The color of the points, such as '#00ff00'.

    >>> draw_pca([[1, 1], [2, 1.5], [3, 3], [4, 3.2], [5, 5]])
    """
    shape("draw_pca", "a right angle is not one")
    values, _ = table(points, "draw_pca", least=2)
    if values.shape[1] not in (2, 3) or values.shape[1] > _host.dimension():
        raise ValueError(f"draw_pca() cannot draw {values.shape[1]} numbers for each point in a frame in {_host.dimension()}D. Draw the scores of pca() instead")
    found = Components(values, False)
    drawing = Drawing(f"Principal components of {len(values):,} points")
    drawing.dots(values, faint(_check.colour(color, BLUE), "a0" if len(values) > 200 else ""), 6.0)
    entries = []
    for index, (direction, variance, share) in enumerate(zip(found.directions, found.variances, found.shares)):
        colour = (RED, AMBER, "#009e73")[index]
        drawing.arrow(found.center + 2 * math.sqrt(variance) * direction, colour, found.center)
        entries.append((f"direction {index + 1}: {_percent(share)} of the variance", colour))
    show_legend(drawing, "", entries)
    return found


class Clusters:
    """What `draw_k_means` found."""

    def __init__(self, centers, labels, spread, steps, is_done):
        self.centers, self.labels = centers, labels
        #: The sum of the squared distances to the center of the own group. The method makes it smaller with every step
        self.spread, self.steps, self.is_done = spread, steps, is_done

    def __repr__(self):
        return f"{len(self.centers)} groups after {self.steps} steps, spread {text(self.spread)}"


def _squares(points, centers):
    """The squared distance of each point to each center."""
    return ((points[:, None, :] - centers[None]) ** 2).sum(axis=2)


def _first_centers(points, count, random):
    """Points of the data that are far apart: each has a chance that grows with its squared distance to those before (k-means++)."""
    chosen = [points[random.integers(len(points))]]
    for _ in range(count - 1):
        far = _squares(points, np.array(chosen)).min(axis=1)
        chosen.append(points[random.choice(len(points), p=far / far.sum())] if far.sum() > 0 else points[random.integers(len(points))])
    return np.array(chosen)


def _k_means(points, centers, most=300):
    """All steps: the centers and the labels after each. A step gives each point to its nearest center or moves the centers."""
    history = [(centers, None)]
    labels = None
    for _ in range(most):
        nearest = _squares(points, centers).argmin(axis=1)
        history.append((centers, nearest))
        if labels is not None and (nearest == labels).all():
            history.pop()
            break
        labels = nearest
        # A center without points stays where it is
        centers = np.array([points[labels == index].mean(axis=0) if (labels == index).any() else center for index, center in enumerate(centers)])
        history.append((centers, labels))
    return history


def draw_k_means(points, count, step=None, start=None, starts=10, seed=0):
    """Draw how k-means divides points into groups, step by step. Gives the centers, the labels and the spread.

    Step 0 shows the first centers. Every odd step gives each point to its nearest center, and every even step moves each
    center to the middle of its points. The method ends when nothing changes. It finds round groups of a similar size,
    and a bad start can end in a bad result, so it begins several times and keeps the best one. The count of groups is
    your decision: the method always finds as many as you ask for.

    points: Points with two or three numbers.
    count: How many groups there are, at most 6.
    step: Which step to show. Without it, the end.
    start: The first centers, to see what a bad start does. Without it, points of the data that are far apart.
    starts: How often it begins with other first centers.
    seed: A whole number. The same one gives the same first centers.

    >>> draw_k_means([[1, 1], [1, 2], [2, 1], [6, 5], [7, 6], [6, 6]], 2)
    """
    shape("draw_k_means", "the nearest center is another one")
    name = "draw_k_means"
    values, _ = table(points, name)
    if values.shape[1] not in (2, 3) or values.shape[1] > _host.dimension():
        raise ValueError(f"{name}() cannot draw {values.shape[1]} numbers for each point in a frame in {_host.dimension()}D")
    many = whole(count, f"{name}() count", 1, len(PALETTE))
    if len(values) < many:
        raise ValueError(f"{name}() needs at least as many points as groups, not {len(values)} points for {many} groups")
    if len(values) > 50_000:
        raise ValueError(f"{name}() can use at most 50,000 points, not {len(values):,}")
    if start is None:
        random = generator(seed)
        runs = [_k_means(values, _first_centers(values, many, random)) for _ in range(whole(starts, f"{name}() starts", 1, 100))]
        history = min(runs, key=lambda run: _spread(values, *run[-1]))
    else:
        first = _check.matrix(start, name)
        if first.shape != (many, values.shape[1]):
            raise ValueError(f"{name}() start needs {many} centers with {values.shape[1]} numbers each, but the shape is {first.shape}")
        history = _k_means(values, first)
    last = len(history) - 1
    at = last if step is None else min(last, whole(step, f"{name}() step", 0, 10_000))
    centers, labels = history[at]
    drawing = Drawing(f"k-means with {many} groups, step {at} of {last}")
    size = 6.0 if len(values) <= 2000 else 4.0
    if labels is None:
        drawing.dots(values, GREY, size)
    entries = []
    for index in range(many):
        colour, sign = PALETTE[index], SIGNS[index]
        if labels is not None:
            own = values[labels == index]
            if len(own):
                drawing.add({"type": "points", "dimension": values.shape[1], "size": size, "color": faint(colour, "b0"), "sign": sign}, points=own.ravel())
            entries.append((f"{len(own):,} points", colour, sign))
        way = np.array([one[index] for one, _ in history[: at + 1]])
        if len(way) > 1 and (way != way[0]).any():
            drawing.lines([way], colour)
        drawing.dots(centers[index], "#ffffff", 17.0)
        drawing.dots(centers[index], colour, 13.0)
    spread = _spread(values, centers, labels)
    show_legend(drawing, f"Step {at} of {last}, spread {text(spread)}", entries)
    return Clusters(centers, labels, spread, at, at == last)


def _spread(points, centers, labels):
    squares = _squares(points, centers)
    return float(squares.min(axis=1).sum() if labels is None else squares[np.arange(len(points)), labels].sum())


def draw_descent(formula, start, rate=0.1, steps=20, color=None):
    """Draw the way downhill of gradient descent: every step goes against the gradient. Gives the points of the way.

    With a small rate the way needs many steps, and with a large one it jumps over the valley or never ends. It finds a
    low point near its start, which is not always the lowest one. In a frame in 3D the way lies on the surface.

    formula: A text such as 'x**2 + 3*y**2', or a function of x and y.
    start: The point where the way starts.
    rate: How far a step goes for a gradient of 1 (the learning rate).
    steps: How many steps there are, at most 10,000.
    color: Such as '#00ff00', or '#00ff0080' for a transparent one.

    >>> draw_descent('x**2/2 + 2*y**2', [4, 1.5], rate=0.2, steps=15)
    """
    shape("draw_descent", "the steepest way is not this one")
    name = "draw_descent"
    values = Values(function_of(formula, "xy", name), 2, 1, name)
    place = np.array(_check.point(start, f"{name}() start"))
    if len(place) != 2:
        raise ValueError(f"{name}() start must have two numbers")
    size, count = positive(rate, f"{name}() rate"), whole(steps, f"{name}() steps", 0, 10_000)
    way = [place]
    problem = None
    for _ in range(count):
        gradient = np.array([slopes(values, [np.array([place[0]]), np.array([place[1]])], axis)[0] for axis in (0, 1)])
        if not np.isfinite(gradient).all():
            problem = f"stops at {tuple(map(text, place))}, because the function has no gradient there".replace("'", "")
            break
        after = place - size * gradient
        if not (np.abs(after) < 1e6).all():
            problem = f"left the picture after {len(way)} steps. The rate {text(size)} is too large"
            break
        if not np.isfinite(values_at(values, *after[:, None])).all():
            problem = f"stops at {tuple(map(text, place))}, because the next step leads to a place where the function has no value".replace("'", "")
            break
        place = after
        way.append(place)
    if problem:
        _host.note(name, problem)
    path = np.array(way)
    heights = values_at(values, *path.T)[0]
    shown = path if _host.dimension() == 2 else np.column_stack([path, heights])[np.isfinite(heights)]
    drawing = Drawing(f"Gradient descent with the rate {text(size)}, {len(path) - 1} steps")
    colour = _check.colour(color, RED)
    if len(shown) > 1:
        drawing.lines([shown], colour)
    if len(shown):
        drawing.dots(shown, colour, 6.0)
        drawing.dots(shown[0], GREY, 10.0)
        drawing.dots(shown[-1], colour, 11.0)
    ended = "it goes away" if problem and "too large" in problem else f"ends at height {text(heights[-1])}" if np.isfinite(heights[-1]) else "the function has no value there"
    show_legend(drawing, f"Rate {text(size)}", [("start", GREY), (f"after {len(path) - 1} {'step' if len(path) == 2 else 'steps'}: {ended}", colour)])
    return path


def draw_regions(predict, x_min=None, x_max=None, y_min=None, y_max=None, groups=None, color=None, count=160):
    """Color the plane by the group that a model gives to each place, in a frame in 2D.

    Where two colors meet is the decision boundary. Draw the points above it with scatter(), which gives the same colors
    to the same groups.

    predict: A function that takes rows with x and y and gives a group for each row, such as the predict of a model.
    x_min: Where the picture starts.
    x_max: Where it ends.
    y_min: The lowest y.
    y_max: The highest y.
    groups: The names of all groups, when the picture may not have all of them.
    color: A list with a color for each group.
    count: How many cells there are across.

    >>> draw_regions(lambda points: points[:, 0] > points[:, 1]**2, -3, 3, -2, 2)
    """
    name = "draw_regions"
    needs(2, name)
    if not callable(predict):
        raise TypeError(f"{name}() needs a function, such as the predict of a model")
    (left, right), (low, high) = _check.span(x_min, x_max, "x", name), _check.span(y_min, y_max, "y", name)
    cells = whole(count, f"{name}() count", 2, 300)
    across, up = (left + (np.arange(cells) + 0.5) * (right - left) / cells, low + (np.arange(cells) + 0.5) * (high - low) / cells)
    rows = np.column_stack([np.tile(across, cells), np.repeat(up, cells)])
    given = np.asarray(predict(rows))
    if given.shape != (len(rows),):
        raise ValueError(f"{name}() needs a function that gives one group for each row, but it gave the shape {given.shape} for {len(rows)} rows")
    found, codes = groups_of(given, f"{name}() group")
    if groups is not None:
        known, _ = groups_of(groups, f"{name}() groups")
        missing = [one for one in found if one not in known]
        if missing:
            raise ValueError(f"{name}() found a group {missing[0]!r} that is not in groups")
        codes = np.array([known.index(one) for one in found])[codes]
        found = known
    colours = palette(color, f"{name}() color")
    if len(colours) < len(found):
        raise ValueError(f"{name}() needs {len(found)} colors for {len(found)} groups, not {len(colours)}")
    painted = np.array([[*bytes_of(colour)[:3], 70] for colour in colours[: len(found)]], dtype=np.uint8)[codes]
    drawing = Drawing(f"Regions of {len(found)} groups")
    drawing.add({"type": "cells", "corner": [left, low], "size": [right - left, high - low], "columns": cells, "rows": cells}, colors=painted.ravel())
    return drawing.drawn()


class Polynomial:
    """What `fit_polynomial` found. Call it with x."""

    def __init__(self, x, y, degree):
        self.degree = degree
        # Powers of large numbers lose their digits, and these polynomials do not
        self._fit = np.polynomial.Chebyshev.fit(x, y, degree)

    @property
    def coefficients(self):
        """For 1, x, x² and so on."""
        return self._fit.convert(kind=np.polynomial.Polynomial).coef

    def __call__(self, x):
        return self._fit(np.asarray(x, dtype=float))

    def error(self, x, y):
        """The root of the mean squared distance to these points."""
        (across, up), _ = complete("error", x=x, y=y)
        return float(np.sqrt(((self(across) - up) ** 2).mean()))


def fit_polynomial(x, y, degree):
    """Give the polynomial of a degree that is nearest to some points (least squares). It is a function for plot().

    A higher degree always comes nearer to the points that it learns from. Whether it says anything about new points, only
    other points can show: error(x, y) of the result gives the usual distance to them.

    x: The first number of each point.
    y: The second number of each point.
    degree: From 0 for a constant to 30.

    >>> plot(fit_polynomial([0, 1, 2, 3, 4], [1, 0, 1, 3, 4], 2), -1, 5)
    """
    (across, up), _ = complete("fit_polynomial", x=x, y=y)
    power = whole(degree, "fit_polynomial() degree", 0, 30)
    different = len(np.unique(across))
    if different <= power:
        raise ValueError(f"fit_polynomial() needs more than {power} different values of x for the degree {power}, not {different}")
    if power == 0 and different == 1:
        across = np.append(across, across[0] + 1.0)
        up = np.append(up, up.mean())
    return Polynomial(across, up, power)


class Network:
    """What `train_network` made."""

    def __init__(self, groups, given, center, scale, layers):
        self.groups, self._center, self._scale = groups, center, scale
        #: The groups as they were given, so that a number stays a number
        self._given = given
        #: For each layer: a table of weights with a row for each input, and a number that is added for each output
        self.layers = layers
        #: The mean cross-entropy before each step
        self.losses = []

    def __repr__(self):
        sizes = [len(self.layers[0][0]), *(len(shift) for _, shift in self.layers)]
        return f"Network {' → '.join(map(str, sizes))}" + (f", loss {self.losses[-1]:.4f}" if self.losses else "")

    def _forward(self, values):
        """What every layer gives. The last one gives chances."""
        results = [values]
        for index, (weights, shift) in enumerate(self.layers):
            sums = results[-1] @ weights + shift
            if index < len(self.layers) - 1:
                results.append(np.tanh(sums))
            else:
                # The largest one is taken away, because the exponential of a large number has no end
                powers = np.exp(sums - sums.max(axis=1, keepdims=True))
                results.append(powers / powers.sum(axis=1, keepdims=True))
        return results

    def chances(self, points):
        """The chance of each group for each point. They are only as good as the model."""
        return self._forward((np.asarray(points, dtype=float) - self._center) / self._scale)[-1]

    def predict(self, points):
        """The most likely group of each point, in the form in which the groups were given."""
        return self._given[self.chances(points).argmax(axis=1)]

    def loss(self, points, groups):
        """The mean cross-entropy for these points: 0 when it is sure and right."""
        values, is_there = table(points, "loss")
        texts, is_named = _named(groups, "loss", is_there)
        unknown = [one for one in texts if one not in self.groups]
        if unknown:
            raise ValueError(f"loss() got the group {short(unknown[0])!r}, which this network has not learned")
        codes = np.array([self.groups.index(one) for one in texts], dtype=int)
        chances = self.chances(values[is_named])[np.arange(len(codes)), codes]
        return float(-np.log(np.maximum(chances, 1e-300)).mean())


def _named(groups, function, is_there):
    """The groups of the points that are there, without those that have none. Also which of these points have one."""
    if len(groups) != len(is_there):
        raise ValueError(f"{function}() needs a group for each point, not {len(groups)} groups for {len(is_there)} points")
    texts = [text for text, is_one in zip(names(groups, f"{function}() groups"), is_there) if is_one]
    is_named = np.array([text != "" for text in texts], dtype=bool)
    left_out(function, int((~is_named).sum()))
    if not is_named.any():
        raise ValueError(f"{function}() needs a group for at least 1 point")
    return [text for text in texts if text], is_named


def train_network(points, groups, hidden=8, steps=500, rate=0.05, seed=0):
    """Train a small neural network that tells groups of points apart. Give its predict to draw_regions().

    Every inner layer uses tanh, and the last one gives a chance for each group (softmax). It learns from all points in
    each step with the method Adam. Every column is standardized with the mean and the spread of these points. More
    neurons and steps come nearer to the points that it learns from, so test it with other ones. The result has
    predict(points), chances(points), loss(points, groups), layers and the losses of all steps.

    points: Rows of numbers, one for each point.
    groups: The name of the group of each point.
    hidden: How many neurons the inner layer has, or a list for more than one, such as [6, 6]. An empty list makes a straight boundary (logistic regression).
    steps: How often it corrects its weights.
    rate: How far one correction goes.
    seed: A whole number. The same one gives the same first weights.

    >>> draw_regions(train_network([[0, 0], [1, 1], [0, 1], [1, 0]], ['a', 'a', 'b', 'b']).predict, -1, 2, -1, 2)
    """
    name = "train_network"
    values, is_there = table(points, name, least=2)
    texts, is_named = _named(groups, name, is_there)
    values, given = values[is_named], np.asarray(groups)[is_there][is_named]
    found, codes = groups_of(texts, f"{name}() groups")
    if len(found) < 2:
        raise ValueError(f"{name}() needs at least two different groups")
    sizes = [whole(size, f"{name}() hidden", 1, 200) for size in np.atleast_1d(np.asarray(hidden)).tolist()]
    count, speed = whole(steps, f"{name}() steps", 0, MOST_STEPS), positive(rate, f"{name}() rate")
    random = generator(seed)
    widths = [values.shape[1], *sizes, len(found)]
    work = len(values) * count * sum(a * b for a, b in zip(widths, widths[1:]))
    if work > MOST_WORK:
        raise ValueError(f"{name}() would need too long. Use fewer points, neurons or steps, by a factor of {math.ceil(work / MOST_WORK)}")
    layers = []
    for inputs, outputs in zip(widths, widths[1:]):
        reach = math.sqrt(6 / (inputs + outputs))
        layers.append([random.uniform(-reach, reach, (inputs, outputs)), np.zeros(outputs)])
    # A column with one value says nothing, and rounding must not make a spread of it
    same = np.array([is_constant(column) for column in values.T])
    network = Network(found, given[[int(np.argmax(codes == index)) for index in range(len(found))]], np.where(same, values[0], values.mean(axis=0)), np.where(same, 1, values.std(axis=0)), layers)
    _learn(network, (values - network._center) / network._scale, codes, count, speed)
    return network


def _slopes(network, values, codes):
    """The loss, and how it changes with every weight (backpropagation)."""
    results = network._forward(values)
    chances = results[-1]
    rows = np.arange(len(codes))
    loss = float(-np.log(np.maximum(chances[rows, codes], 1e-300)).mean())
    error = chances.copy()
    error[rows, codes] -= 1
    error /= len(codes)
    gradients = []
    for index in range(len(network.layers) - 1, -1, -1):
        gradients.append([results[index].T @ error, error.sum(axis=0)])
        if index > 0:
            error = (error @ network.layers[index][0].T) * (1 - results[index] ** 2)
    return loss, gradients[::-1]


def _learn(network, values, codes, count, rate, first=0.9, second=0.999):
    """The method Adam. It remembers the mean of the slopes and of their squares."""
    memory = [[(np.zeros_like(one), np.zeros_like(one)) for one in layer] for layer in network.layers]
    for step in range(1, count + 1):
        loss, gradients = _slopes(network, values, codes)
        network.losses.append(loss)
        size = rate * math.sqrt(1 - second**step) / (1 - first**step)
        for layer, slopes_of_layer, kept in zip(network.layers, gradients, memory):
            for index, gradient in enumerate(slopes_of_layer):
                mean, square = kept[index]
                mean = first * mean + (1 - first) * gradient
                square = second * square + (1 - second) * gradient**2
                kept[index] = (mean, square)
                layer[index] = layer[index] - size * mean / (np.sqrt(square) + 1e-8)


def confusion_matrix(truth, predicted):
    """Give how often each group was taken for each other one. Rows are the true groups, and columns the predicted ones.

    The groups are in the order of their names. The numbers on the diagonal are right. When one group is much larger
    than the others, a model that always says its name is right most of the time, so look at every row.

    truth: The true group of each row.
    predicted: The group that a model gave to each row.

    >>> heat_map(confusion_matrix(['a', 'a', 'b', 'b'], ['a', 'b', 'b', 'b']), write=True)
    """
    if len(truth) != len(predicted) or len(truth) == 0:
        raise ValueError(f"confusion_matrix() needs two lists of the same length, not {len(truth)} and {len(predicted)} values")
    pairs = [pair for pair in zip(names(truth, "confusion_matrix() groups"), names(predicted, "confusion_matrix() groups")) if all(pair)]
    left_out("confusion_matrix", len(truth) - len(pairs))
    if not pairs:
        raise ValueError("confusion_matrix() needs at least 1 row in which no group is missing")
    _, codes = groups_of([text for column in zip(*pairs) for text in column], "confusion_matrix() groups", 50)
    size = codes.max() + 1
    return np.bincount(codes[: len(pairs)] * size + codes[len(pairs) :], minlength=size * size).reshape(size, size)
