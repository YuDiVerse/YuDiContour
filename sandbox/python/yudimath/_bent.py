"""What the numbers of a frame mean when its axes are not straight. The app bends what is drawn, see `src/core/math/coordinates.ts`.

A point and a field have the order of the coordinates, such as (r, theta). A graph is a height over the others, and in polar
coordinates that is r over theta.
"""

import numpy as np

NAMES = {
    "polar": ("r", "theta"),
    "logarithmic": ("x", "y"),
    "cylindrical": ("r", "theta", "z"),
    "spherical": ("r", "theta", "phi"),
    "own": ("u", "v", "w"),
}

#: The coordinates that a graph goes over, and last the one that is its height
_GRAPH_ORDER = {"polar": (1, 0), "spherical": (1, 2, 0)}

#: The functions that draw a height over the other coordinates
GRAPHS = frozenset(
    "plot plot_surface plot_tangent plot_derivative plot_riemann fill_between plot_limit plot_taylor plot_slopes plot_solution "
    "plot_columns plot_tangent_plane histogram plot_density box_plot bar_chart draw_distribution draw_means draw_intervals "
    "draw_p_value draw_bayes".split()
)

#: As the app gives them, or None for straight axes
_coordinates = None


def start(coordinates):
    global _coordinates
    _coordinates = coordinates


def system():
    """Such as 'polar', or None for straight axes."""
    return None if _coordinates is None else _coordinates["type"]


def bends_shapes():
    return _coordinates is None or _coordinates.get("bendsShapes", False)


def _axis(place, function):
    """The coordinate that the first, second or third variable of a function is."""
    order = _GRAPH_ORDER.get(system(), (0, 1, 2)) if function in GRAPHS else (0, 1, 2)
    return order[place]


def name_of(letter, function):
    """What the coordinate is called that has this letter in a frame with straight axes."""
    return letter if _coordinates is None or letter == "t" else NAMES[system()][_axis("xyz".index(letter), function)]


def variables(letters, function):
    """The names of the variables in a formula. `letters` are those that a frame with straight axes has."""
    return tuple(name_of(letter, function) for letter in letters)


def span_of(letter, function):
    """The whole range of a coordinate that has one, such as a turn of an angle. None for the others."""
    if _coordinates is None or letter not in "xyz":
        return None
    return _coordinates["ranges"][_axis("xyz".index(letter), function)]


def is_logarithm(letter, function):
    """Only positive numbers have a place on this axis."""
    return system() == "logarithmic" and _coordinates["logs"][_axis("xyz".index(letter), function)]


def steps(span, count, letter, function):
    """Numbers from one end to the other that have about the same distance on the axis."""
    low, high = span
    if not is_logarithm(letter, function) or high <= 0:
        return np.linspace(low, high, count)
    # What is not positive has no place, so most of the numbers are for the rest
    return np.geomspace(low if low > 0 else high * 1e-12, high, count)


def is_turned(function):
    """A graph has its height first and not last."""
    return function in GRAPHS and system() in _GRAPH_ORDER


def meaning():
    """For a message, such as 'polar coordinates'."""
    return "the mapping of this frame" if system() == "own" else f"{system()} coordinates"
