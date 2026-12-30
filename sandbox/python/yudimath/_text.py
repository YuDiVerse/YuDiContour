"""Formulas, matrices and plain texts. All of them have the same arguments for their place and their look."""

import numpy as np

from . import _check, _host
from ._check import one_of, positive
from ._shapes import latex_number, place_of

#: Longer formulas and texts are not accepted by the app. See `LIMITS.formulaLength`
LONGEST = 5_000
#: The largest distance from the point. See `LIMITS.textDistance`
FARTHEST = 1_000

SIDES = ("center", "above", "below", "left", "right", "above left", "above right", "below left", "below right")
FONTS = ("sans", "serif", "mono")
#: To the right and up
PLANES = {"xy": ([1, 0, 0], [0, 1, 0]), "xz": ([1, 0, 0], [0, 0, 1]), "yz": ([0, 1, 0], [0, 0, 1])}


def show_text(
    text, location, color=None, size=None, bold=False, italic=False, font="sans", width=None, side="below right", distance=0, turn=0,
    background=None, border=None, opacity=1, fixed=False, plane=None,
):
    r"""Show words at a point, or in a corner of the frame.

    An area that the code draws later covers it, and in 3D whatever is in front of it.

    text: The words. \n begins a new line.
    location: The point, or a corner of the frame such as 'top left', where it stays.
    color: Such as '#00ff00'. Without it, the color of text.
    size: Its height in pixels at a zoom of 100%, where 50 is one unit. Without it, 20. It grows with the zoom.
    bold: True for thick letters.
    italic: True for slanted letters.
    font: Such as 'serif', the one of formulas, or 'mono', the one of code. Without it, 'sans'.
    width: Longer lines break here. It counts like the size.
    side: Where it is, seen from the point: 'center', 'above', 'left', 'above left' and so on, or 'free' for a side where it covers nothing.
    distance: How far it is from the point, counted like the size.
    turn: The degrees that it turns to the left.
    background: A color behind it, such as '#fde68a80', or True for the color of the frame. A number from 0 to 1 says how much of that.
    border: A color for a line around it, or True for a quiet one.
    opacity: From 0, which is invisible, to 1.
    fixed: True: it keeps its size on the screen in every zoom, like the numbers of the axes.
    plane: In 3D, where it lies: 'xy', 'xz', 'yz', or two vectors to the right and up. Without it, it turns to the viewer.

    >>> show_text('Start', [2, 1], side='above', distance=6)
    """
    if not isinstance(text, str):
        raise TypeError(f"show_text() text must be a text, not {type(text).__name__}. Write str(…) or f'{{…}}' around a number")
    thing = {"type": "text", "text": text}
    if width is not None:
        thing["width"] = positive(width, "show_text() width")
    if italic:
        thing["italic"] = True
    if one_of(font, FONTS, "show_text() font") != "sans":
        thing["font"] = font
    return _show(thing, text, location, color, size, bold, side, distance, turn, background, border, opacity, fixed, plane, "show_text")


def show_formula(
    formula, location, color=None, size=None, bold=False, side="below right", distance=0, turn=0,
    background=None, border=None, opacity=1, fixed=False, plane=None,
):
    r"""Show a formula at a point, or in a corner of the frame.

    formula: LaTeX. The r before the quotes keeps its backslashes.
    location: The point, or a corner of the frame such as 'top left', where it stays.
    color: Such as '#00ff00'. Without it, the color of text.
    size: Its height in pixels at a zoom of 100%, where 50 is one unit. Without it, 20. It grows with the zoom.
    bold: True for thick letters.
    side: Where it is, seen from the point: 'center', 'above', 'left', 'above left' and so on, or 'free' for a side where it covers nothing.
    distance: How far it is from the point, counted like the size.
    turn: The degrees that it turns to the left.
    background: A color behind it, such as '#fde68a80', or True for the color of the frame. A number from 0 to 1 says how much of that.
    border: A color for a line around it, or True for a quiet one.
    opacity: From 0, which is invisible, to 1.
    fixed: True: it keeps its size on the screen in every zoom, like the numbers of the axes.
    plane: In 3D, where it lies: 'xy', 'xz', 'yz', or two vectors to the right and up. Without it, it turns to the viewer.

    >>> show_formula(r'\frac{a}{b}', [2, 2], size=28)
    """
    if not isinstance(formula, str):
        raise TypeError(f"show_formula() formula must be a text, not {type(formula).__name__}")
    thing = {"type": "formula", "formula": formula}
    return _show(thing, formula, location, color, size, bold, side, distance, turn, background, border, opacity, fixed, plane, "show_formula")


def draw_matrix(
    matrix, location, color=None, size=None, bold=False, side="below right", distance=0, turn=0,
    background=None, border=None, opacity=1, fixed=False, plane=None,
):
    """Show the numbers of a matrix at a point, or in a corner of the frame.

    matrix: A list of rows.
    location: The point, or a corner of the frame such as 'top left', where it stays.
    color: Such as '#00ff00'. Without it, the color of text.
    size: Its height in pixels at a zoom of 100%, where 50 is one unit. Without it, 20. It grows with the zoom.
    bold: True for thick letters.
    side: Where it is, seen from the point: 'center', 'above', 'left', 'above left' and so on, or 'free' for a side where it covers nothing.
    distance: How far it is from the point, counted like the size.
    turn: The degrees that it turns to the left.
    background: A color behind it, such as '#fde68a80', or True for the color of the frame. A number from 0 to 1 says how much of that.
    border: A color for a line around it, or True for a quiet one.
    opacity: From 0, which is invisible, to 1.
    fixed: True: it keeps its size on the screen in every zoom, like the numbers of the axes.
    plane: In 3D, where it lies: 'xy', 'xz', 'yz', or two vectors to the right and up. Without it, it turns to the viewer.

    >>> draw_matrix([[1, 2], [3, 4]], [0, 0], size=24)
    """
    rows = [" & ".join(map(latex_number, row)) for row in _check.matrix(matrix, "draw_matrix").tolist()]
    formula = r"\begin{bmatrix} " + r" \\ ".join(rows) + r" \end{bmatrix}"
    thing = {"type": "formula", "formula": formula}
    return _show(thing, formula, location, color, size, bold, side, distance, turn, background, border, opacity, fixed, plane, "draw_matrix")


def _show(thing, text, location, color, size, bold, side, distance, turn, background, border, opacity, fixed, plane, function):
    if len(text) > LONGEST:
        what = {"draw_matrix": "matrix", "show_formula": "formula"}.get(function, "text")
        raise ValueError(f"{function}() {what} is too large to show: it needs {len(text):,} characters, and {LONGEST:,} are possible")
    thing.update(place_of(location, function))
    if "position" in thing:
        del thing["side"]
        found = one_of(side, (*SIDES, "free"), f"{function}() side")
        if found != "free":
            thing["side"] = found
        away = _check.number(distance, f"{function}() distance")
        if abs(away) > FARTHEST:
            raise ValueError(f"{function}() distance can be at most {FARTHEST:,}, not {distance}")
        # A text that looks for its side stays a little away from the point
        if away != 0:
            thing["distance"] = away
    # Without a colour it is the colour of text, which depends on the theme
    if color is not None:
        thing["color"] = _check.colour(color)
    if size is not None:
        thing["size"] = positive(size, f"{function}() size")
    if bold:
        thing["bold"] = True
    degrees = _check.number(turn, f"{function}() turn")
    if degrees % 360 != 0:
        thing["turn"] = degrees % 360
    for name, value in (("background", background), ("border", border)):
        if value is None or value is False:
            continue
        if name == "background" and not isinstance(value, (bool, str)):
            thing[name] = _part(value, f"{function}() background")
        else:
            thing[name] = True if value is True else _check.colour(value)
    strength = _part(opacity, f"{function}() opacity")
    if strength < 1:
        thing["opacity"] = strength
    if fixed:
        thing["fixed"] = True
    if plane is not None:
        thing["plane"] = _plane(plane, function)
        if "corner" in thing:
            raise ValueError(f"{function}() can have a plane or stay in a corner, but not both")
    return _host.add(thing)


def _part(value, name):
    part = _check.number(value, name)
    if not 0 <= part <= 1:
        raise ValueError(f"{name} must be from 0 to 1, not {value}")
    return part


def _plane(value, function):
    if _host.dimension() != 3:
        raise ValueError(f"{function}() plane needs a frame in 3D")
    if isinstance(value, str):
        right, up = PLANES[one_of(value, tuple(PLANES), f"{function}() plane", "or two vectors")]
        return [list(map(float, right)), list(map(float, up))]
    try:
        right, up = np.asarray(value, dtype=float)
        if right.shape != (3,) or not np.isfinite([right, up]).all():
            raise ValueError
    except (TypeError, ValueError):
        raise ValueError(f"{function}() plane must be 'xy', 'xz', 'yz' or two vectors with three numbers each") from None
    if not np.linalg.norm(np.cross(right, up)) > 1e-12 * np.linalg.norm(right) * np.linalg.norm(up):
        raise ValueError(f"{function}() plane needs two vectors in different directions")
    return [right.tolist(), up.tolist()]
