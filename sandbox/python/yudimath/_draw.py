"""Drawing functions for single objects: vectors, points, areas, formulas and matrices."""

import numpy as np

from . import _check, _host, _shapes

#: Longer formulas are not accepted by the app. See `LIMITS.formulaLength`
LONGEST_FORMULA = 5_000


def draw(vector, color=None, start=None):
    """Draw a vector, from the origin or from another point.

    vector: Two or three numbers. A frame in 3D shows two numbers in the plane z = 0.
    color: Such as '#00ff00', or '#00ff0080' for a transparent one.
    start: The point where the vector starts, with as many numbers. Without it, the origin.

    >>> draw([2, 3], color='#22c55e')
    """
    values = _check.point(vector, "draw() vector")
    begin = [0.0] * len(values) if start is None else _check.point(start, "draw() start")
    if len(begin) != len(values):
        raise ValueError(f"draw() start must have {len(values)} numbers like the vector, not {len(begin)}")
    end = [first + second for first, second in zip(begin, values)]
    _host.add({"type": "vector", "start": begin, "end": end, "color": _check.colour(color)})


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
    thing = {"type": "points", "dimension": values.shape[1], "size": diameter, "color": _check.colour(color)}
    _host.add(thing, points=values.ravel())


def fill_determinant(matrix, color=None, sign=False):
    """Fill the area or volume that the columns of a matrix span. Gives the determinant.

    Its size is the determinant of the matrix. The sign says on which side the columns lie: it is negative when the
    second one is clockwise from the first one, or when three of them have the order of a left hand.

    matrix: A 2x2 matrix for an area, or a 3x3 matrix for a volume, which needs a frame in 3D.
    color: Such as '#00ff00'. It is half transparent, unless you write the transparency yourself.
    sign: True writes the determinant, makes a negative one red, and shows the way from the first column to the second.

    >>> fill_determinant([[2, 1], [0, 1]])
    """
    values = _check.matrix(matrix, "fill_determinant")
    if values.shape not in ((2, 2), (3, 3)):
        raise ValueError(f"fill_determinant() needs a 2x2 or 3x3 matrix, but the shape is {values.shape}")
    size = _determinant(values)
    filled = _check.colour(color, _shapes.RED if sign and size < 0 else _shapes.BLUE)
    # Half transparent, unless the user wrote the transparency: `#rgba` and `#rrggbbaa` have it
    if color is None or len(color.strip().lstrip("#")) not in (4, 8):
        filled += "80"
    _host.add({
        "type": "determinant",
        "dimension": len(values),
        "vectors": values.T.tolist(),
        "determinant": size,
        "color": filled,
    })
    if sign:
        _show_sign(values, size, filled[:7])
    return size


def _determinant(values):
    """Exact for whole numbers, where np.linalg.det gives 1e-16 for a determinant of 0."""
    result = float(np.linalg.det(values))
    if np.abs(values).max() < 1e4 and (values == np.round(values)).all():
        return float(round(result))
    # As large as rounding makes a determinant that is 0
    return 0.0 if abs(result) <= 1e-14 * float(np.prod(np.linalg.norm(values, axis=0))) else result


def _show_sign(values, size, colour):
    first, second = values.T[:2]
    drawing = _shapes.Drawing(f"Determinant {_shapes.text(size)}")
    drawing.label(rf"\det = {_latex_number(size)}", values.sum(axis=1) / 2)
    if len(values) == 3 or size == 0:
        return
    angle = np.arctan2(first[0] * second[1] - first[1] * second[0], first @ second)
    turn = np.arctan2(first[1], first[0]) + np.linspace(0, angle, 40)
    arc = 0.4 * min(np.linalg.norm(first), np.linalg.norm(second)) * np.stack([np.cos(turn), np.sin(turn)], axis=1)
    drawing.lines([arc[:-5]], colour)
    drawing.arrow(arc[-1], colour, arc[-6])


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
