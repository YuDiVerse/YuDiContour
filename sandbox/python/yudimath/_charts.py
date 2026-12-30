"""Charts of measured values."""

import math

import numpy as np

from . import _bent, _check, _host
from ._check import positive, whole
from ._columns import SIGNS, bytes_of, complete, groups_of, is_constant, left_out, names, numbers, palette, short, show_legend
from ._shapes import AMBER, BLUE, GREY, Drawing, faint, needs, text

#: From low to high. They get brighter all the way, so they are right without colours too. From viridis, which is CC0
SCALE = ("#440154", "#3b528b", "#21918c", "#5ec962", "#fde725")
#: Below and above a middle
TWO_SIDES = ("#2166ac", "#92c5de", "#f7f7f7", "#f4a582", "#b2182b")
#: Beyond these counts points lie on each other, so they get smaller and transparent
MANY, VERY_MANY = 1_000, 10_000
#: The most points of one call, bars, and cells of a heat map
MOST_POINTS, MOST_BARS, MOST_CELLS = 200_000, 1_000, 100_000
#: The curve of a density has at most so many
MOST_BELL_POINTS = 20_000
#: A longer side does not fit into a picture of the browser
MOST_IN_A_ROW = 8_192


def scatter(x, y, z=None, group=None, value=None, color=None, size=None, title=""):
    """Draw a point for each row of the data.

    A row with a missing value is left out, and a note says how many there were. Many points are smaller and
    transparent, so that one sees where most of them are.

    x: The first number of each row.
    y: The second number of each row.
    z: The third number, in 3D.
    group: A name for each row, such as a species. Every group gets its own color and sign, and a legend.
    value: One more number for each row, which becomes the color of the point. The legend shows the scale.
    color: One color for all points, or a list with a color for each group.
    size: The diameter in pixels.
    title: What the legend says above the groups or the scale.

    >>> scatter([1, 2, 3, 4], [1.2, 1.9, 3.4, 3.8])
    >>> scatter([1, 2, 3, 4], [1, 3, 2, 4], group=['a', 'b', 'a', 'b'], title='Kind')
    """
    if group is not None and value is not None:
        raise ValueError("scatter() can show a group or a value with its colors, but not both")
    if z is not None and _host.dimension() == 2:
        raise ValueError("scatter() with z needs a frame in 3D")
    lists = {"x": x, "y": y, **({} if z is None else {"z": z}), **({} if value is None else {"value": value})}
    columns, is_there = complete("scatter", **lists)
    count = len(columns[0])
    if count > MOST_POINTS:
        raise ValueError(f"scatter() can draw at most {MOST_POINTS:,} points, not {count:,}. Take a part of them, such as x[::10]")
    shades = columns.pop() if value is not None else None
    points = np.column_stack(columns)
    diameter = (7.0 if count <= MANY else 5.0 if count <= VERY_MANY else 3.0) if size is None else positive(size, "scatter() size")
    if diameter > 200:
        raise ValueError(f"scatter() size must be at most 200, not {size}")
    strength = "" if count <= MANY else "a0" if count <= VERY_MANY else "60"
    drawing = Drawing(f"{count:,} points" + (f" of {short(title)}" if title else ""))
    thing = {"type": "points", "dimension": points.shape[1], "size": diameter}

    if group is not None:
        if len(group) != len(is_there):
            raise ValueError(f"scatter() needs a group for each point, not {len(group)} groups for {len(is_there)} points")
        found, codes = groups_of(group, "scatter() group")
        codes = codes[is_there]
        colours = palette(color, "scatter() color")
        if len(colours) < len(found):
            raise ValueError(f"scatter() needs {len(found)} colors for {len(found)} groups, not {len(colours)}")
        for index, _ in enumerate(found):
            drawing.add({**thing, "color": faint(colours[index], strength), "sign": SIGNS[index]}, points=points[codes == index].ravel())
        show_legend(drawing, short(title), [(short(name) or "(no name)", colours[index][:7], SIGNS[index]) for index, name in enumerate(found)])
    elif shades is not None:
        low, high = float(shades.min()), float(shades.max())
        painted = _painted(shades, SCALE, low, high)
        if strength:
            painted[:, 3] = int(strength, 16)
        drawing.add({**thing, "color": GREY}, points=points.ravel(), colors=painted.ravel())
        show_legend(drawing, short(title), scale=(SCALE, _ends(low, high)))
    else:
        drawing.add({**thing, "color": faint(_check.colour(color), strength)}, points=points.ravel())
    return drawing.drawn()


def _ends(low, high):
    return [text(low), text((low + high) / 2), text(high)] if high > low else [text(low)]


def _painted(values, scale, low, high):
    """Red, green, blue and the opacity for each value. A missing one is not there at all."""
    stops = np.array([bytes_of(colour)[:3] for colour in scale], dtype=float)
    part = np.full(values.shape, 0.5) if high <= low else np.clip((values - low) / (high - low), 0, 1)
    is_missing = np.isnan(values)
    at = np.where(is_missing, 0, part) * (len(stops) - 1)
    first = np.minimum(at.astype(int), len(stops) - 2)
    rest = (at - first)[..., None]
    result = np.empty((*values.shape, 4), dtype=np.uint8)
    result[..., :3] = np.round(stops[first] * (1 - rest) + stops[first + 1] * rest)
    result[..., 3] = np.where(is_missing, 0, 255)
    return result


def histogram(values, bins=None, low=None, high=None, density=False, color=None):
    """Draw how many values lie in each part of their range. Gives the heights and the borders of the bars.

    Another count of bins can show another picture of the same data, so try several.

    values: The measured numbers.
    bins: How many bars there are. Without it, a count that fits the data.
    low: Where the first bar starts. Without it, at the smallest value.
    high: Where the last bar ends. Without it, at the largest value.
    density: True makes the area of all bars 1, to compare them with the curve of a distribution.
    color: Such as '#00ff00', or '#00ff0080' for a transparent one.

    >>> histogram([1, 2, 2, 3, 3, 3, 4, 4, 5], bins=5)
    """
    (found,), _ = complete("histogram", values=values)
    start = float(found.min()) if low is None else _check.number(low, "histogram() low")
    end = float(found.max()) if high is None else _check.number(high, "histogram() high")
    if low is None and high is None and start == end:
        start, end = start - 0.5, end + 0.5
    if not start < end:
        raise ValueError("histogram() low must be less than high")
    inside = found[(found >= start) & (found <= end)]
    if len(inside) < len(found):
        _host.note("histogram", f"has {len(found) - len(inside):,} of {len(found):,} values outside of its range")
    if bins is None:
        bins = _count_of_bins(inside, end - start)
    heights, borders = np.histogram(inside, whole(bins, "histogram() bins", 1, MOST_BARS), (start, end))
    if density:
        # All values count, also those outside, so that the bars fit to the curve of the distribution
        heights = heights / (len(found) * np.diff(borders))
    drawing = Drawing(f"Histogram of {len(found):,} values", "histogram")
    _bars(drawing, borders[:-1], borders[1:], np.zeros(len(heights)), heights.astype(float), _check.colour(color, BLUE))
    return heights, borders


def _count_of_bins(values, size):
    """The rule of Freedman and Diaconis, which looks at the middle half of the data, or that of Sturges."""
    if len(values) < 2:
        return 1
    spread = np.subtract(*np.percentile(values, [75, 25]))
    usual = math.ceil(math.log2(len(values))) + 1
    return int(min(200, max(usual, math.ceil(size / (2 * spread / len(values) ** (1 / 3)))))) if spread > 0 else usual


def _bars(drawing, left, right, low, high, colour):
    """Rectangles with a border."""
    is_there = low != high
    left, right, low, high = left[is_there], right[is_there], low[is_there], high[is_there]
    corners = np.stack([np.stack([left, low], 1), np.stack([right, low], 1), np.stack([right, high], 1), np.stack([left, high], 1)], axis=1)
    drawing.areas(list(corners), faint(colour, "70"))
    drawing.lines([[*bar, bar[0]] for bar in corners], colour[:7])


def plot_density(values, width=None, color=None):
    """Draw a smooth curve that shows where the values are. The area below it is 1. Gives the width that it used.

    Every value becomes a small bell, and the curve is their sum. Wide bells hide what is in the data, and narrow ones
    show what is only chance.

    values: The measured numbers.
    width: The standard deviation of each bell. Without it, a width that fits data with one hill (the rule of Scott).
    color: Such as '#00ff00', or '#00ff0080' for a transparent one.

    >>> plot_density([1, 2, 2, 3, 3, 3, 4, 4, 5])
    """
    (found,), _ = complete("plot_density", least=2, values=values)
    if width is None:
        if is_constant(found):
            raise ValueError("plot_density() needs a width, because all values are the same")
        wide = float(found.std(ddof=1)) * len(found) ** (-1 / 5)
    else:
        wide = positive(width, "plot_density() width")
    start, end = found.min() - 4 * wide, found.max() + 4 * wide
    if end - start > 511 * wide / 6:
        at, heights = _narrow_density(found, wide)
    else:
        at = _bent.steps([start, end], 512, "x", "plot_density")
        heights = _density(found, wide, at)
    drawing = Drawing(f"Density of {len(found):,} values", "plot_density")
    colour = _check.colour(color, AMBER)
    drawing.areas([np.column_stack([np.concatenate([at, at[::-1]]), np.concatenate([heights, np.zeros(len(at))])])], faint(colour, "30"))
    drawing.lines([np.column_stack([at, heights])], colour)
    return wide


def _narrow_density(found, wide):
    """The curve for bells that are narrow compared with the range: places near the values, and the heights there."""
    step = wide / 6
    start = found.min()
    cells = np.rint((found - start) / step)
    beside = np.arange(-24.0, 25.0)
    known = np.unique(cells)
    near = np.unique((known[:, None] + beside).ravel()) if len(known) <= MOST_BELL_POINTS else known
    if len(near) > MOST_BELL_POINTS:
        raise ValueError(f"plot_density() needs a larger width for values from {text(start)} to {text(found.max())}, not {text(wide)}")
    total = np.zeros(len(near))
    parts = max(1, len(found) // 50_000)
    for values, middles in zip(np.array_split(found, parts), np.array_split(cells, parts)):
        places = middles[:, None] + beside
        bells = np.exp(-(((start + step * places - values[:, None]) / wide) ** 2) / 2)
        total += np.bincount(np.searchsorted(near, places.ravel()), bells.ravel(), len(near))
    # Where bells end, the curve lies on the axis up to the next one
    is_end = np.diff(near, prepend=-np.inf, append=np.inf) > 1.5
    total[is_end[:-1] | is_end[1:]] = 0
    return start + step * near, total / (len(found) * wide * math.sqrt(2 * math.pi))


def _density(found, wide, at):
    total = np.zeros(len(at))
    # In parts, because all values at once need much memory
    for part in np.array_split(found, max(1, len(found) // 2000)):
        total += np.exp(-(((at[:, None] - part) / wide) ** 2) / 2).sum(axis=1)
    return total / (len(found) * wide * math.sqrt(2 * math.pi))


def box_plot(groups, labels=None, points=True, color=None):
    """Draw a box for each group of values, one beside the other at x = 1, 2, 3 and so on. Gives the quartiles of each.

    The line in the box is the median, and the box has the middle half of the values. The whiskers go to the last values
    that are at most 1.5 times the height of the box away from it. Values beyond them are points of their own.

    groups: A list of numbers, a list of such lists, or a dictionary with a name for each list.
    labels: The names below the boxes.
    points: True also shows every value when a group has at most 50, because a box alone hides how few there are.
    color: Such as '#00ff00', or '#00ff0080' for a transparent one.

    >>> box_plot({'before': [4, 5, 5, 6, 9], 'after': [6, 7, 7, 8, 8]})
    """
    if isinstance(groups, dict):
        labels, groups = list(groups) if labels is None else labels, list(groups.values())
    elif len(groups) and np.ndim(groups[0]) == 0:
        groups = [groups]
    if not 1 <= len(groups) <= MOST_BARS:
        raise ValueError(f"box_plot() needs 1 to {MOST_BARS:,} groups, not {len(groups)}")
    if labels is not None and len(labels) != len(groups):
        raise ValueError(f"box_plot() needs a label for each group, not {len(labels)} labels for {len(groups)} groups")
    drawing = Drawing(f"{len(groups)} box plots" if len(groups) > 1 else "Box plot", "box_plot")
    colour = _check.colour(color, BLUE)
    result = []
    lines, singles, shown = [], [], []
    for index, values in enumerate(groups, start=1):
        (found,), _ = complete("box_plot", **{f"group {index}": values})
        lowest, first, median, third, highest = _box(found)
        result.append([first, median, third])
        left, right = index - 0.3, index + 0.3
        drawing.areas([[[left, first], [right, first], [right, third], [left, third]]], faint(colour, "40"))
        lines += [
            [[left, first], [right, first], [right, third], [left, third], [left, first]], [[left, median], [right, median]],
            [[index, third], [index, highest]], [[index, first], [index, lowest]],
            [[index - 0.12, highest], [index + 0.12, highest]], [[index - 0.12, lowest], [index + 0.12, lowest]],
        ]  # fmt: skip
        outside = found[(found < lowest) | (found > highest)]
        singles += [[index, value] for value in outside]
        if points and len(found) <= 50:
            inside = found[(found >= lowest) & (found <= highest)]
            # Beside each other, in the order of the data, so that the same values can be counted
            shown += [[index - 0.22 + 0.44 * ((step * 0.618) % 1), value] for step, value in enumerate(inside)]
    drawing.lines(lines, colour[:7])
    if shown:
        drawing.dots(shown, faint(colour, "90"), 5.0)
    if singles:
        drawing.dots(singles, colour[:7], 7.0)
    if labels is not None:
        low = [at for _, at in [*(row[0] for row in lines), *singles]]
        if _bent.is_logarithm("y", "box_plot"):
            low = [at for at in low if at > 0] or low
        _write_below(drawing, names(labels, "box_plot() labels"), min(low))
    return np.array(result)


def _box(values):
    """The ends of the whiskers and the three quartiles."""
    first, median, third = np.percentile(values, [25, 50, 75])
    reach = 1.5 * (third - first)
    # With few values the last one within reach can be inside the box
    return min(first, values[values >= first - reach].min()), first, median, third, max(third, values[values <= third + reach].max())


def _write_below(drawing, labels, low):
    """Names below everything that is drawn."""
    for index, name in enumerate(labels, start=1):
        drawing.words(short(name), [index, low], size=18, side="below", distance=20, yields=True)  # room for the number of the axis


def bar_chart(heights, labels=None, errors=None, meaning=None, color=None):
    """Draw a bar for each number, from 0, at x = 1, 2, 3 and so on.

    heights: The numbers, or a dictionary with a name for each.
    labels: The names below the bars.
    errors: The length of the line up and down, for the spread of the data (SD) or for how unsure the number is (SE, CI).
    meaning: What the errors are, such as 'SD', 'SE' or '95% CI'. They need it, because these are very different.
    color: One color, or a list with a color for each bar.

    >>> bar_chart({'apples': 3, 'pears': 5, 'plums': 2})
    """
    if isinstance(heights, dict):
        labels, heights = list(heights) if labels is None else labels, list(heights.values())
    values = numbers(heights, "bar_chart() heights")
    if not 1 <= len(values) <= MOST_BARS:
        raise ValueError(f"bar_chart() needs 1 to {MOST_BARS:,} numbers, not {len(values)}")
    if labels is not None and len(labels) != len(values):
        raise ValueError(f"bar_chart() needs a label for each bar, not {len(labels)} labels for {len(values)} bars")
    left_out("bar_chart", int(np.isnan(values).sum()))
    if np.isnan(values).all():
        raise ValueError("bar_chart() needs at least 1 value, not 0")
    drawing = Drawing(f"{len(values)} bars" if len(values) > 1 else "1 bar", "bar_chart")
    colours = [_check.colour(color, BLUE)] * len(values) if color is None or isinstance(color, str) else palette(color, "bar_chart() color")
    if len(colours) < len(values):
        raise ValueError(f"bar_chart() needs a color for each bar, not {len(colours)} colors for {len(values)} bars")
    at = np.arange(1.0, len(values) + 1)
    shown = np.nan_to_num(values)
    for colour in dict.fromkeys(colours[: len(values)]):
        own = np.array([one == colour for one in colours[: len(values)]])
        _bars(drawing, at[own] - 0.35, at[own] + 0.35, np.zeros(own.sum()), shown[own], colour)
    if errors is not None:
        _errors(drawing, "bar_chart", at, values, errors, meaning, 0.12)
    if labels is not None:
        labels = names(labels, "bar_chart() labels")
        if _bent.is_logarithm("y", "bar_chart"):
            # The bars go down without an end, so their names are above them
            tops = shown + (0 if errors is None else np.nan_to_num(np.broadcast_to(np.asarray(errors, dtype=float), (2, len(values)))[1]))
            for name, x, top in zip(labels, at, tops):
                drawing.words(short(name), [x, top], size=18, side="above", distance=8, yields=True)
        else:
            _write_below(drawing, labels, min(0.0, float(np.nanmin(values))))
    return drawing.drawn()


def error_bars(x, y, errors, meaning=None, color=None):
    """Draw points with a line up and down for their spread or their uncertainty.

    x: The first number of each point.
    y: The second number of each point.
    errors: The length of the line to each side: one number, a list, or a list for below and a list for above.
    meaning: What the lines are, such as 'SD', 'SE' or '95% CI'. They need it, because these are very different.
    color: Such as '#00ff00', or '#00ff0080' for a transparent one.

    >>> error_bars([1, 2, 3], [2, 3, 2.5], 0.4, meaning='SE')
    """
    across, up = numbers(x, "error_bars() x"), numbers(y, "error_bars() y")
    if len(across) != len(up):
        raise ValueError(f"error_bars() needs lists of the same length, not {len(across)} values for x and {len(up)} values for y")
    if len(across) == 0:
        raise ValueError("error_bars() needs at least 1 value, not 0")
    colour = _check.colour(color, BLUE)
    drawing = Drawing(f"{len(across)} points with error bars")
    is_there = ~(np.isnan(across) | np.isnan(up))
    drawing.dots(np.column_stack([across, up])[is_there], colour, 8.0)
    size = np.ptp(across[is_there]) if is_there.any() else 0
    _errors(drawing, "error_bars", across, up, errors, meaning, 0.015 * size if size > 0 else 0.1, colour)
    return drawing.drawn()


def _errors(drawing, function, x, y, errors, meaning, cap, colour=GREY):
    """The lines, and a legend that says what they are."""
    if not isinstance(meaning, str) or not meaning.strip():
        raise ValueError(f"{function}() needs the meaning of the errors, such as meaning='SD' for the spread of the data, 'SE' for the mean, or '95% CI'")
    try:
        sizes = np.asarray(errors, dtype=float)
        below, above = np.broadcast_to(sizes, (2, len(x)))
    except (TypeError, ValueError):
        raise ValueError(f"{function}() errors must be one number, a number for each point, or two such lists") from None
    if (sizes < 0).any() or np.isinf(sizes).any():
        raise ValueError(f"{function}() errors must be finite and not negative")
    is_there = ~(np.isnan(x) | np.isnan(y) | np.isnan(below) | np.isnan(above))
    left_out(function, int((~is_there).sum()))
    x, low, high = x[is_there], (y - below)[is_there], (y + above)[is_there]
    starts = np.concatenate([np.column_stack([x, low]), np.column_stack([x - cap, low]), np.column_stack([x - cap, high])])
    ends = np.concatenate([np.column_stack([x, high]), np.column_stack([x + cap, low]), np.column_stack([x + cap, high])])
    drawing.segments(starts, ends, colour[:7])
    show_legend(drawing, "", [(f"± {short(meaning)}", colour[:7])])


def heat_map(values, x=None, y=None, middle=None, title="", write=False):
    """Draw a rectangle of cells whose colors show numbers, in a frame in 2D.

    values: Rows of numbers. The first row is the lowest one. A cell without a value stays empty.
    x: Where the first column starts and the last one ends, as [start, end]. Without it, column 1 is around x = 1.
    y: The same for the rows.
    middle: A number with a meaning, such as 0 for a correlation. Colors then show the two sides of it.
    title: What the legend says above the scale.
    write: True writes the number into each cell. There can be at most 400.

    >>> heat_map([[1, 2, 3], [2, 4, 6]], title='Product')
    """
    needs(2, "heat_map")
    try:
        cells = np.asarray(values, dtype=float)
    except (TypeError, ValueError):
        raise TypeError("heat_map() needs rows of numbers that have the same length") from None
    if cells.ndim != 2 or cells.size == 0:
        raise ValueError(f"heat_map() needs rows of numbers, but the shape is {cells.shape}")
    if cells.size > MOST_CELLS or np.isinf(cells).any() or np.isnan(cells).all():
        raise ValueError(f"heat_map() needs finite numbers in at most {MOST_CELLS:,} cells, not {cells.size:,}")
    rows, columns = cells.shape
    if max(rows, columns) > MOST_IN_A_ROW:
        raise ValueError(f"heat_map() can have at most {MOST_IN_A_ROW:,} rows and as many columns, not {rows:,} and {columns:,}")
    left, right = [0.5, columns + 0.5] if x is None else _range_of(x, "x")
    low, high = [0.5, rows + 0.5] if y is None else _range_of(y, "y")
    least, most = float(np.nanmin(cells)), float(np.nanmax(cells))
    scale = SCALE
    if middle is not None:
        center = _check.number(middle, "heat_map() middle")
        reach = max(most - center, center - least)
        least, most, scale = center - reach, center + reach, TWO_SIDES
    drawing = Drawing(f"Heat map with {rows} rows and {columns} columns")
    drawing.add(
        {"type": "cells", "corner": [left, low], "size": [right - left, high - low], "columns": columns, "rows": rows},
        colors=_painted(cells, scale, least, most).ravel(),
    )
    if write:
        if cells.size > 400:
            raise ValueError(f"heat_map() can write at most 400 numbers, not {cells.size:,}")
        painted = _painted(cells, scale, least, most)
        largest = float(np.nanmax(np.abs(cells))) if (cells[~np.isnan(cells)] % 1).any() else None
        # Black on a bright cell and white on a dark one
        light = painted[..., :3] @ [0.299, 0.587, 0.114]
        for row, column in np.argwhere(~np.isnan(cells)):
            at = [left + (column + 0.5) * (right - left) / columns, low + (row + 0.5) * (high - low) / rows]
            drawing.words(_in_cell(cells[row, column], largest), at, "#000000" if light[row, column] > 130 else "#ffffff", size=18, side="center", yields=True)
    show_legend(drawing, short(title), scale=(scale, _ends(least, most)))
    return drawing.drawn()


def _in_cell(value, largest):
    """A number that is short enough for a cell. All of them have the same decimals, which suit the largest one."""
    if largest is None:
        # Whole numbers, such as counts, with all their digits
        return f"{value:.0f}" if abs(value) < 1e7 else f"{value:.2g}"
    decimals = max(0, 2 - math.ceil(math.log10(largest)))
    return f"{value:.{decimals}f}" if decimals < 6 and largest < 1e7 else f"{value:.2g}"


def _range_of(ends, letter):
    try:
        start, end = ends
    except (TypeError, ValueError):
        raise TypeError(f"heat_map() {letter} must have a start and an end, such as [0, 10]") from None
    return _check.span(start, end, letter, "heat_map")


def name_axes(x, y, z=None):
    """Write what the axes mean into the frame, at its borders.

    x: The meaning of the first coordinate, with its unit.
    y: The meaning of the second coordinate.
    z: The meaning of the third coordinate, in 3D.

    >>> name_axes('height in cm', 'weight in kg')
    """
    given = [short(one) for one in (x, y, z) if one is not None]
    drawing = Drawing("Names of the axes")
    drawing.add({"type": "legend", "title": "", "entries": [], "axes": given})
    return drawing.drawn()
