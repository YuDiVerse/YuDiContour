"""Makes statistics-reference.json, the reference values for the functions for statistics and data science.

    pip install numpy scipy scikit-learn
    python tests/fixtures/make_statistics_reference.py

Each case has a line of code for a frame and the result that SciPy or scikit-learn gives for the same thing. `tolerance`
is the largest error that is allowed, as a part of the number, or of 1 when the number is smaller. With `relative` it is
always a part of the number, for the small chances in the tails.
"""

import json
from pathlib import Path

import numpy as np
from scipy import stats
from sklearn.cluster import KMeans
from sklearn.decomposition import PCA
from sklearn.linear_model import LinearRegression, LogisticRegression
from sklearn.metrics import confusion_matrix, log_loss, mean_squared_error
from sklearn.model_selection import train_test_split
from sklearn.neural_network import MLPClassifier
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import PolynomialFeatures, StandardScaler

rng = np.random.default_rng(20261225)
cases = []


def plain(value):
    if value is None or isinstance(value, (str, bool)):
        return value
    if isinstance(value, dict):
        return {key: plain(one) for key, one in value.items()}
    if isinstance(value, (list, tuple, np.ndarray)):
        return [plain(one) for one in (value.tolist() if hasattr(value, "tolist") else value)]
    return float(value)


def case(code, expected, tolerance=1e-10, mode="2d", relative=False):
    cases.append({"code": code, "expected": plain(expected), "mode": mode, "tolerance": tolerance, "relative": relative})


def rounded(values, digits=2):
    return np.round(values, digits).tolist()


# Distributions: density, both tails, and the way back

DISTRIBUTIONS = [
    ("'normal', 3, 2", stats.norm(3, 2)), ("'normal'", stats.norm()), ("'t', 1", stats.t(1)), ("'t', 4.5", stats.t(4.5)), ("'t', 300", stats.t(300)),
    ("'chi2', 1", stats.chi2(1)), ("'chi2', 7", stats.chi2(7)), ("'chi2', 150", stats.chi2(150)), ("'f', 3, 17", stats.f(3, 17)), ("'f', 40, 8", stats.f(40, 8)),
    ("'uniform', -1, 4", stats.uniform(-1, 5)), ("'exponential', 2.5", stats.expon(scale=2.5)), ("'gamma', 0.3, 2", stats.gamma(0.3, scale=2)),
    ("'gamma', 60, 0.1", stats.gamma(60, scale=0.1)), ("'beta', 2, 5", stats.beta(2, 5)), ("'beta', 0.5, 0.5", stats.beta(0.5, 0.5)),
    ("'beta', 300, 700", stats.beta(300, 700)), ("'cauchy', 1, 2", stats.cauchy(1, 2)), ("'lognormal', 0, 0.5", stats.lognorm(0.5)),
    ("'binomial', 20, 0.3", stats.binom(20, 0.3)), ("'binomial', 1000, 0.5", stats.binom(1000, 0.5)), ("'binomial', 5, 1", stats.binom(5, 1)),
    ("'poisson', 4.2", stats.poisson(4.2)), ("'poisson', 900", stats.poisson(900)),
]  # fmt: skip
CHANCES = [0.001, 0.025, 0.3, 0.5, 0.8, 0.975, 0.999]

for text, known in DISTRIBUTIONS:
    is_count = hasattr(known, "pmf") and isinstance(known.dist, stats.rv_discrete)
    inside = [float(x) for x in known.ppf(CHANCES)]
    if text.startswith("'beta', 0.5"):
        inside = inside[1:-1]
    case(f"distribution({text}).pdf({inside})", known.pmf(inside) if is_count else known.pdf(inside), 1e-10, relative=True)
    case(f"distribution({text}).cdf({inside})", known.cdf(inside), 1e-10, relative=True)
    case(f"distribution({text}).sf({inside})", known.sf(inside), 1e-10, relative=True)
    case(f"distribution({text}).ppf({CHANCES})", known.ppf(CHANCES), 1e-10)
    # Far out in both tails, where 1 minus the other side would have no digits left
    if not text.startswith(("'uniform'", "'beta', 0.5", "'binomial', 5")):
        far = float(known.isf(1e-13))
        case(f"distribution({text}).sf({far})", known.sf(far), 1e-9, relative=True)
        low = float(known.ppf(1e-13))
        if not is_count:
            case(f"distribution({text}).cdf({low})", known.cdf(low), 1e-9, relative=True)
    mean, sd = known.mean(), known.std()
    if np.isfinite(mean) and np.isfinite(sd):
        case(f"[distribution({text}).mean, distribution({text}).sd]", [mean, sd])
case("[distribution('cauchy').mean, distribution('cauchy').sd, distribution('t', 1).mean, distribution('t', 2).sd]", [None] * 4)
case("draw_distribution(distribution('normal', 1, 2), low=0, high=3)", stats.norm(1, 2).cdf(3) - stats.norm(1, 2).cdf(0))
case("draw_distribution(distribution('normal'), low=8, high=9)", stats.norm.sf(8) - stats.norm.sf(9), 1e-10, relative=True)
case("draw_distribution(distribution('binomial', 10, 0.5), low=3, high=5)", sum(stats.binom.pmf(k, 10, 0.5) for k in (3, 4, 5)))
case("draw_distribution(distribution('poisson', 3), high=2)", stats.poisson.cdf(2, 3))

# Tests

case("draw_p_value(2.1, distribution('t', 18))", 2 * stats.t.sf(2.1, 18))
case("draw_p_value(-2.1, distribution('t', 18))", 2 * stats.t.sf(2.1, 18))
case("draw_p_value(-1, distribution('normal'), side='left')", stats.norm.cdf(-1))
case("draw_p_value(9.3, distribution('chi2', 4), side='right')", stats.chi2.sf(9.3, 4))
case("draw_p_value(12, distribution('f', 2, 30), side='right')", stats.f.sf(12, 2, 30), 1e-10, relative=True)
for k, n, p in ((15, 20, 0.5), (3, 20, 0.35), (10, 20, 0.5), (0, 12, 0.2), (9, 30, 0.5), (1, 40, 0.1)):
    case(f"draw_p_value({k}, distribution('binomial', {n}, {p}))", stats.binomtest(k, n, p).pvalue)
    case(f"draw_p_value({k}, distribution('binomial', {n}, {p}), side='right')", stats.binomtest(k, n, p, alternative="greater").pvalue)
for sizes, shift in (((8, 12), 0.5), ((30, 9), 2.0), ((2, 2), 1.0)):
    a, b = rounded(rng.normal(5, 1, sizes[0])), rounded(rng.normal(5 + shift, 2, sizes[1]))
    known = stats.ttest_ind(a, b, equal_var=False)
    case(f"r = t_test({a}, {b})\n[r.statistic, r.df, r.p]", [known.statistic, known.df, known.pvalue])
    known = stats.ttest_1samp(a, 4.5)
    case(f"r = t_test({a}, mean=4.5)\n[r.statistic, r.df, r.p]", [known.statistic, known.df, known.pvalue])

# Intervals: how many of them contain the mean, from the same samples

for size, count, level, seed in ((10, 100, 0.95, 0), (5, 60, 0.8, 3), (40, 200, 0.99, 7)):
    values = np.random.default_rng(seed).normal(5, 2, (count, size))
    low, high = stats.t.interval(level, size - 1, loc=values.mean(axis=1), scale=stats.sem(values, axis=1))
    code = f"draw_intervals(distribution('normal', 5, 2), size={size}, count={count}, level={level}, seed={seed})"
    case(code, ((low <= 5) & (high >= 5)).sum())

# Lines

for count, spread in ((12, 1.0), (40, 3.0), (3, 0.5)):
    x = rounded(rng.uniform(0, 10, count))
    y = rounded(1.5 * np.array(x) - 2 + rng.normal(0, spread, count))
    line = stats.linregress(x, y)
    case(f"r = draw_regression({x}, {y})\n[r.slope, r.intercept, r.slope_error, r.r2]", [line.slope, line.intercept, line.stderr, line.rvalue**2], 1e-9)
    case(f"correlation({x}, {y})", stats.pearsonr(x, y).statistic, 1e-12)
    times = stats.t.ppf(0.95, count - 2)
    case(f"draw_regression({x}, {y}, level=0.9).slope_interval", [line.slope - times * line.stderr, line.slope + times * line.stderr], 1e-9)
    # Both bands, from the usual equations of the matrices instead of the short formulas
    design = np.column_stack([np.ones(count), x])
    left = np.linalg.inv(design.T @ design)
    rest = np.array(y) - design @ (left @ design.T @ y)
    variance = rest @ rest / (count - 2)
    for is_new in (False, True):
        at = [np.array([1, place]) for place in (0, 5, 12)]
        reach = [stats.t.ppf(0.975, count - 2) * np.sqrt(variance * (one @ left @ one + is_new)) for one in at]
        case(f"draw_regression({x}, {y}).reach([0, 5, 12], is_new={is_new})", reach, 1e-9)
case("correlation([1, 2, 3], [-2, -4, -6])", -1)

# Bayes

for wins, losses, a, b in ((7, 3, 1, 1), (0, 5, 2, 2), (300, 200, 0.5, 0.5)):
    after = stats.beta(a + wins, b + losses)
    code = f"r = draw_bayes({wins}, {losses}, {a}, {b})\n[r.mean, r.sd, r.ppf(0.025), r.ppf(0.975)]"
    case(code, [after.mean(), after.std(), after.ppf(0.025), after.ppf(0.975)], 1e-9)

# Data

values = rounded(rng.gamma(2, 3, 60))
case(f"[summary({values})[name] for name in ('mean', 'median', 'sd', 'se')]", [np.mean(values), np.median(values), stats.tstd(values), stats.sem(values)])
grid = np.linspace(min(values), max(values), 9).tolist()
known = stats.gaussian_kde(values)
case(f"width = plot_density({values})\nfrom yudimath._charts import _density\n[width, *_density(np.array({values}), width, np.array({grid}))]", [known.factor * np.std(values, ddof=1), *known(grid)])
case(f"box_plot({values}).tolist()", [np.percentile(values, [25, 50, 75])])
heights = stats.rv_histogram(np.histogram(values, 7)).pdf([1, 5, 9])
case(f"h, b = histogram({values}, bins=7, density=True)\n[h[np.searchsorted(b, one) - 1] for one in (1, 5, 9)] + [float((h * np.diff(b)).sum())]", [*heights, 1])

# Principal components

for shape, scales in (((30, 2), [3, 1]), ((25, 3), [1, 5, 2]), ((12, 5), [1, 10, 100, 2, 3])):
    points = rounded(rng.normal(size=shape) @ rng.normal(size=(shape[1], shape[1])) * scales)
    known = PCA().fit(points)
    code = f"r = pca({points})\n[r.directions.tolist(), r.shares.tolist(), r.variances.tolist(), r.scores[:3].tolist()]"
    case(code, [known.components_, known.explained_variance_ratio_, known.explained_variance_, known.transform(points)[:3]], 1e-9)
    scaled = (np.array(points) - np.mean(points, axis=0)) / np.std(points, axis=0, ddof=1)
    case(f"r = pca({points}, standardize=True)\n[r.directions.tolist(), r.shares.tolist()]", [PCA().fit(scaled).components_, PCA().fit(scaled).explained_variance_ratio_], 1e-9)

# Groups

for size, count in ((40, 3), (60, 4), (9, 2)):
    points = rounded(rng.normal(size=(size, 2)) + rng.integers(0, 3, (size, 1)) * 4)
    start = points[:count]
    known = KMeans(count, init=np.array(start), n_init=1, tol=0, max_iter=300, algorithm="lloyd").fit(points)
    case(f"r = draw_k_means({points}, {count}, start={start})\n[r.centers.tolist(), r.labels.tolist(), r.spread]", [known.cluster_centers_, known.labels_, known.inertia_])

# Polynomials

x = rounded(rng.uniform(-3, 3, 25))
y = rounded(np.sin(x) + rng.normal(0, 0.2, 25))
for degree in (0, 1, 3, 9):
    known = make_pipeline(PolynomialFeatures(degree, include_bias=False), LinearRegression()).fit(np.reshape(x, (-1, 1)), y) if degree else None
    at = np.array([[-2.5], [0], [2]])
    found = known.predict(at) if known else np.full(3, np.mean(y))
    error = mean_squared_error(y, known.predict(np.reshape(x, (-1, 1))) if known else np.full(25, np.mean(y))) ** 0.5
    case(f"r = fit_polynomial({x}, {y}, {degree})\n[*r([-2.5, 0, 2]), r.error({x}, {y})]", [*found, error], 1e-7)
case("fit_polynomial([0, 1, 2, 3], [1, 2, 5, 10], 2).coefficients.tolist()", [1, 0, 1], 1e-9)

# Networks: the same first weights and the same corrections. scikit-learn has another output for two groups, so there are three

points = StandardScaler().fit_transform(rng.normal(size=(60, 2)) + rng.integers(0, 3, (60, 1)) * [1.5, -1])
groups = np.where(points[:, 0] > 0.6, "c", np.where(points[:, 1] > 0, "a", "b"))
points = StandardScaler().fit_transform(points)
for hidden, steps in (((5,), 40), ((4, 3), 25), ((), 30)):
    widths = [2, *hidden, 3]
    known = MLPClassifier(hidden, activation="tanh", alpha=0, learning_rate_init=0.05, batch_size=60, shuffle=False, max_iter=1).fit(points, groups)
    layers = [(rng.normal(0, 0.5, (a, b)).round(3), rng.normal(0, 0.2, b).round(3)) for a, b in zip(widths, widths[1:])]
    for index, (weights, shift) in enumerate(layers):
        known.coefs_[index][...], known.intercepts_[index][...] = weights, shift
    # Forgets the step that `fit` made
    known._optimizer.t = 0
    for memory in (known._optimizer.ms, known._optimizer.vs):
        for one in memory:
            one[...] = 0
    first = known.predict_proba(points[:4])
    first_loss = log_loss(groups, known.predict_proba(points))
    known.shuffle = False
    for _ in range(steps):
        known.partial_fit(points, groups)
    code = "\n".join([
        "from yudimath import _learning",
        f"points, groups = np.array({points.tolist()}), {groups.tolist()}",
        f"net = train_network(points, groups, hidden={list(hidden)}, steps=0)",
        f"net.layers = [[np.array(w), np.array(b)] for w, b in {[(w.tolist(), b.tolist()) for w, b in layers]}]",
        "first = net.chances(points[:4]).tolist()",
        "_learning._learn(net, (points - net._center) / net._scale, np.array(['abc'.index(one) for one in groups]), " + f"{steps}, 0.05)",
        "[first, net.losses[0], net.loss(points, groups), net.chances(points[:4]).tolist()]",
    ])
    case(code, [first, first_loss, log_loss(groups, known.predict_proba(points)), known.predict_proba(points[:4])], 1e-7)

# Without an inner layer it is logistic regression, whose best answer is known
known = LogisticRegression(C=np.inf, tol=1e-10, max_iter=10_000)
mixed = np.where(rng.random(60) < 0.25, rng.choice(["a", "b", "c"], 60), groups)
known.fit(points, mixed)
case(f"net = train_network({points.tolist()}, {mixed.tolist()}, hidden=[], steps=3000, rate=0.05)\nnet.losses[-1]", log_loss(mixed, known.predict_proba(points)), 1e-5)

truth, guess = rng.integers(0, 4, 50).tolist(), rng.integers(0, 4, 50).tolist()
case(f"confusion_matrix({truth}, {guess}).tolist()", confusion_matrix(truth, guess))
case("[len(one) for one in split_data(list(range(17)), test=0.3)]", [len(one) for one in train_test_split(list(range(17)), test_size=0.3)])

path = Path(__file__).with_name("statistics-reference.json")
path.write_text("[\n" + ",\n".join(json.dumps(one) for one in cases) + "\n]\n", encoding="utf-8", newline="\n")
print(len(cases), "cases")
