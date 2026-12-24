"""Drawing functions for single objects: vectors, points, areas, formulas and matrices."""

import numpy as np

from . import _check, _host

#: Longer formulas are not accepted by the app. See `LIMITS.formulaLength`
LONGEST_FORMULA = 5_000


def draw(vector, color=None):
    """Draw a vector from the origin.

    vector: Two or three numbers. A frame in 3D shows two numbers in the plane z = 0.
    color: Such as '#00ff00', or '#00ff0080' for a transparent one.

    >>> draw([2, 3], color='#22c55e')
    """
    end = _check.point(vector, "draw() vector")
    _host.add({"type": "vector", "start": [0.0] * len(end), "end": end, "color": _check.colour(color)})


def draw_points(points, color=None, size=None):
    """Draw points.

    points: A list of points, each with two or three numbers.
    color: Such as '#00ff00', or '#00ff0080' for a transparent one.
    size: The diameter in pixels. Without it, 7.

    >>> draw_points([[1, 2], [3, 1], [-2, -1]], size=10)
    """
    values = _check.matrix(points, "draw_points")
    if values.shape[1] not in (2, 3):
        raise ValueError(f"draw_points() needs two or three numbers for each point, but the shape is {values.shape}")
    diameter = 7.0 if size is None else _check.number(size, "draw_points() size")
    if not 0 < diameter <= 200:
        raise ValueError(f"draw_points() size must be more than 0 and at most 200, not {size}")
    _host.add({
        "type": "points",
        "dimension": values.shape[1],
        "points": values.ravel().tolist(),
        "size": diameter,
        "color": _check.colour(color),
    })


def fill_determinant(matrix, color=None):
    """Fill the area or volume that the columns of a matrix span.

    Its size is the determinant of the matrix.

    matrix: A 2x2 matrix for an area, or a 3x3 matrix for a volume, which needs a frame in 3D.
    color: Such as '#00ff00'. It is half transparent, unless you write the transparency yourself.

    >>> fill_determinant([[2, 1], [0, 1]])
    """
    values = _check.matrix(matrix, "fill_determinant")
    if values.shape not in ((2, 2), (3, 3)):
        raise ValueError(f"fill_determinant() needs a 2x2 or 3x3 matrix, but the shape is {values.shape}")
    filled = _check.colour(color)
    # Half transparent, unless the user wrote the transparency: `#rgba` and `#rrggbbaa` have it
    if color is None or len(color.strip().lstrip("#")) not in (4, 8):
        filled += "80"
    _host.add({
        "type": "determinant",
        "dimension": len(values),
        "vectors": values.T.tolist(),
        "determinant": float(np.linalg.det(values)),
        "color": filled,
    })


def show_formula(formula, location, color=None, size=None):
    r"""Show a formula at a point.

    formula: LaTeX. The r before the quotes keeps its backslashes. It has up to 5,000 characters and 10 levels.
    location: The point, with two or three numbers.
    color: Such as '#00ff00'. Without it, the color of text.
    size: The height of the text in pixels. Without it, 16.

    >>> show_formula(r'\frac{a}{b}', [2, 2], size=28)
    """
    if not isinstance(formula, str):
        raise TypeError(f"show_formula() formula must be a text, not {type(formula).__name__}")
    _label(formula, location, color, size, "show_formula")


def draw_matrix(matrix, location, color=None, size=None):
    """Show the numbers of a matrix at a point.

    matrix: A list of rows.
    location: The point, with two or three numbers.
    color: Such as '#00ff00'. Without it, the color of text.
    size: The height of the text in pixels. Without it, 16.

    >>> draw_matrix([[1, 2], [3, 4]], [0, 0], size=24)
    """
    rows = [" & ".join(map(_latex_number, row)) for row in _check.matrix(matrix, "draw_matrix").tolist()]
    text = r"\begin{bmatrix} " + r" \\ ".join(rows) + r" \end{bmatrix}"
    _label(text, location, color, size, "draw_matrix")


def _label(formula, location, color, size, function):
    if len(formula) > LONGEST_FORMULA:
        what = "matrix" if function == "draw_matrix" else "formula"
        raise ValueError(f"{function}() {what} is too large to show: it needs {len(formula):,} characters, and {LONGEST_FORMULA:,} are possible")
    label = {
        "type": "formula",
        "formula": formula,
        "position": _check.point(location, f"{function}() location"),
    }
    # Without a colour it is the colour of text, which depends on the theme
    if color is not None:
        label["color"] = _check.colour(color)
    if size is not None:
        label["size"] = _check.number(size, f"{function}() size")
        if label["size"] <= 0:
            raise ValueError(f"{function}() size must be positive, not {size}")
    _host.add(label)


def _latex_number(value):
    if value == int(value) and abs(value) < 1e6:
        return str(int(value))
    if abs(value) >= 1000 or abs(value) < 0.001:
        digits, exponent = f"{value:.2e}".split("e")
        return rf"{digits} \cdot 10^{{{int(exponent)}}}"
    return f"{value:.3f}".rstrip("0").rstrip(".")
