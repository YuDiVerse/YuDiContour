"""Drawing functions for linear algebra. A matrix is a map: its columns are the places where the base vectors go."""

import math

import numpy as np

from . import _check, _host
from ._check import whole
from ._evaluate import Values
from ._learning import fit_polynomial
from ._shapes import (
    AMBER, BLUE, GREEN, GREY, PINK, RED, TINY, VIOLET, Drawing, faint, needs, shape, square_matrix, text, tuple_text, unit, vector,
)  # fmt: skip

#: Lines of the grid to each side of the origin
GRID, GRID_MOST = {2: 5, 3: 2}, {2: 50, 3: 6}
#: Points of the circle of `draw_svd`
AROUND = 360
#: What the rounding of all steps can add to an eigenvalue, compared with the size of the matrix, with room
ROUNDED = 1000 * np.finfo(float).eps


def partway(matrix, t, straight=False):
    """Give the matrix that is part of the way from the identity to this one.

    It turns and stretches at the same time, so a rotation stays a rotation on the way and does not collapse.
    The area becomes 0 on the way only when the determinant is negative, or at the end when it is 0.

    matrix: A 2x2 or 3x3 matrix.
    t: From 0 for the identity to 1 for the matrix.
    straight: True moves every point on a straight line, which keeps the eigenvectors on their lines. Half a turn then collapses.

    >>> draw(partway([[0, -1], [1, 0]], 0.5) @ [2, 1])
    """
    values = _check.matrix(matrix, "partway")
    if values.shape not in ((2, 2), (3, 3)):
        raise ValueError(f"partway() needs a 2x2 or 3x3 matrix, but the shape is {values.shape}")
    part = _check.number(t, "partway() t")
    if not 0 <= part <= 1:
        raise ValueError(f"partway() t must be from 0 to 1, not {t}")
    # Exactly, because rounding would show in the numbers that the user prints
    if part in (0, 1):
        return np.eye(len(values)) if part == 0 else values
    if straight:
        return (1 - part) * np.eye(len(values)) + part * values
    turn, stretch = _turn_and_stretch(values)
    return turn(part) @ ((1 - part) * np.eye(len(values)) + part * stretch)


def draw_map(matrix, t=1, color=None, reach=None, straight=False):
    """Show what a matrix does with the grid and with the base vectors.

    Gives the matrix that is drawn. The first base vector is red and the second one green, as in the frame.

    matrix: A 2x2 matrix, or a 3x3 matrix in a frame in 3D.
    t: How far the grid is on its way, from 0 for the identity to 1 for the matrix. Use a parameter for it.
    color: The color of the grid, such as '#00ff00'.
    reach: Lines to each side of the origin. Without it, 5, or 2 in 3D.
    straight: True moves every point on a straight line. See partway.

    >>> draw_map([[2, 1], [1, 1]], 0.5)
    """
    shape("draw_map", "the grid of a matrix is not made of straight lines")
    name = "draw_map"
    values = square_matrix(matrix, name)
    size = len(values)
    now = partway(values, t, straight)
    most = GRID[size] if reach is None else whole(reach, f"{name}() reach", 1, GRID_MOST[size])
    drawing = Drawing(f"Grid moved by the matrix with the columns {' and '.join(map(tuple_text, now.T))}")
    drawing.segments(*(ends @ now.T for ends in _lattice(size, most)), faint(_check.colour(color, BLUE), "70"))
    for column, colour in zip(now.T, (RED, GREEN, BLUE)):
        drawing.arrow(column, colour)
    return now


def draw_eigenvectors(matrix, color=None):
    """Draw the lines that a matrix maps to themselves, with their eigenvalues.

    Gives a list of pairs: the eigenvalue and a vector of length 1. It has only the real ones. When every vector of a
    plane is an eigenvector, two of them stand for the plane.

    matrix: A 2x2 matrix, or a 3x3 matrix in a frame in 3D.
    color: Such as '#00ff00'.

    >>> draw_eigenvectors([[2, 1], [1, 2]])
    """
    shape("draw_eigenvectors", "a matrix does not only stretch an arrow along a line")
    name = "draw_eigenvectors"
    values = square_matrix(matrix, name)
    colour = _check.colour(color, AMBER)
    found = _eigenspaces(values)
    if not found:
        _host.note(name, "found no real eigenvalue. The matrix turns every vector away from its line")
    drawing = Drawing(f"Eigenvectors for {' and '.join(text(value) for value, _ in found) or 'no real eigenvalue'}")
    for value, space in found:
        if len(space) == len(values):
            _host.note(name, f"found that every vector is an eigenvector, with the eigenvalue {text(value)}")
        _space(drawing, space, colour)
        for direction in space:
            drawing.arrow(direction, colour)
        drawing.formula(rf"\lambda = {_latex(value)}", 2.5 * unit(space.sum(axis=0)), colour)
    return [(value, direction) for value, space in found for direction in space]


def draw_span(vectors, color=None):
    """Draw all points that sums of multiples of these vectors reach.

    Gives the dimension: 0 for the origin only, 1 for a line, 2 for a plane, 3 for the whole space.

    vectors: A list of vectors with the same size.
    color: Such as '#00ff00'.

    >>> draw_span([[1, 2], [2, 4]])
    """
    shape("draw_span", "the multiples of a vector are not on a straight line")
    values = _of_frame(vectors, "draw_span", "vector")
    colour = _check.colour(color)
    space, _ = _range_and_kernel(values.T)
    drawing = Drawing(f"Span of {' and '.join(map(tuple_text, values[:4]))}: {_kind_of(space)}")
    _space(drawing, space, colour)
    for one in values:
        drawing.arrow(one, colour)
    return len(space)


def draw_column_space(matrix, color=None):
    """Draw all points that a matrix can reach: the span of its columns. Gives its dimension, which is the rank.

    matrix: A matrix with two rows, or three rows in a frame in 3D.
    color: Such as '#00ff00'.

    >>> draw_column_space([[1, 2], [2, 4]])
    """
    shape("draw_column_space", "the multiples of a vector are not on a straight line")
    values = _of_frame(_check.matrix(matrix, "draw_column_space").T, "draw_column_space", "column").T
    space, _ = _range_and_kernel(values)
    drawing = Drawing(f"Column space: {_kind_of(space)}")
    _space(drawing, space, _check.colour(color))
    return len(space)


def draw_null_space(matrix, color=None):
    """Draw all points that a matrix maps to the origin. Gives the dimension of this space.

    matrix: A matrix with two columns, or three columns in a frame in 3D.
    color: Such as '#00ff00'.

    >>> draw_null_space([[1, 2], [2, 4]])
    """
    shape("draw_null_space", "the multiples of a vector are not on a straight line")
    _, space = _range_and_kernel(_of_frame(matrix, "draw_null_space", "row"))
    drawing = Drawing(f"Null space: {_kind_of(space)}")
    _space(drawing, space, _check.colour(color, PINK))
    return len(space)


def draw_projection(vector, onto, color=None):
    """Draw a vector and its shadow on a line or a plane. Gives the shadow.

    The rest of the vector is at a right angle to the line or the plane.

    vector: Two or three numbers.
    onto: A vector along the line, or a list of two vectors in the plane.
    color: The color of the shadow, such as '#00ff00'.

    >>> draw_projection([2, 3], [3, 1])
    """
    shape("draw_projection", "a right angle is not one")
    name = "draw_projection"
    values = _vector(vector, f"{name}() vector")
    is_one = hasattr(onto, "__len__") and len(onto) > 0 and not hasattr(onto[0], "__len__")
    space, _ = _range_and_kernel(_of_frame([onto] if is_one else onto, name, "vector", len(values)).T)
    shadow = space.T @ (space @ values)
    drawing = Drawing(f"Shadow {tuple_text(shadow)} of the vector {tuple_text(values)}")
    _space(drawing, space, GREY)
    rest = values - shadow
    drawing.segments([shadow], [values], GREY)
    if min(np.linalg.norm(rest), np.linalg.norm(shadow)) > TINY * np.linalg.norm(values):
        _right_angle(drawing, shadow, -shadow, rest)
    drawing.arrow(values, BLUE)
    drawing.arrow(shadow, _check.colour(color, AMBER))
    return shadow


def draw_least_squares(points, degree=1, color=None, squares=False):
    """Draw the line or the polynomial that is nearest to some points, and the error at each point.

    It makes the sum of the squares of the vertical errors as small as possible. Gives the coefficients, from the
    highest power down, as np.polyval needs them.

    points: A list of points with two numbers each.
    degree: With 1 a line, with 2 a parabola, up to 9.
    color: Such as '#00ff00'.
    squares: True draws the square of each error.

    >>> draw_least_squares([[-2, -1], [0, 1], [1, 1], [3, 4]])
    """
    shape("draw_least_squares", "the squares do not have the size of the errors")
    name = "draw_least_squares"
    needs(2, name)
    values = _check.matrix(points, name)
    if values.shape[1] != 2:
        raise ValueError(f"{name}() needs two numbers for each point, but the shape is {values.shape}")
    order = whole(degree, f"{name}() degree", 0, 9)
    x, y = values.T
    if len(np.unique(x)) <= order:
        raise ValueError(f"{name}() of degree {order} needs points at {order + 1} different places on the x axis. Otherwise many curves are equally near")
    colour = _check.colour(color, AMBER)
    # Powers of large numbers, such as years, lose their digits. So the picture does not use the coefficients
    curve = fit_polynomial(x, y, order)
    best = curve.coefficients[::-1]
    onto = curve(x)
    drawing = Drawing(f"Least squares of {len(x)} points: {_polynomial(best)}")
    if squares:
        size = np.abs(y - onto)
        # To the side that has more room
        across_x = x + np.where(x < x.mean(), -size, size)
        corners = np.stack([x, y, across_x, y, across_x, onto, x, onto], axis=1).reshape(-1, 4, 2)
        drawing.areas(corners[size > 0], faint(RED, "30"))
    drawing.segments(np.stack([x, y], axis=1), np.stack([x, onto], axis=1), RED)
    room = max(np.ptp(x), 1.0)
    ends = [float(x.min() - 5 * room), float(x.max() + 5 * room)]
    drawing.plot({"type": "graph", "x": ends, "color": colour}, Values(curve, 1, 1, name), name)
    drawing.dots(values, BLUE)
    return best


def draw_coordinates(vector, basis, color=None):
    """Draw how a vector is made of the vectors of another basis. Gives its coordinates in that basis.

    vector: Two or three numbers.
    basis: A matrix whose columns are the vectors of the basis.
    color: The color of the vector, such as '#00ff00'.

    >>> draw_coordinates([3, 2], [[1, -1], [1, 1]])
    """
    shape("draw_coordinates", "arrows cannot be added one after the other")
    name = "draw_coordinates"
    values = _vector(vector, f"{name}() vector")
    columns = square_matrix(basis, name)
    if len(columns) != len(values):
        raise ValueError(f"{name}() needs a basis with {len(values)} vectors for this vector")
    if len(_range_and_kernel(columns)[0]) < len(values):
        raise ValueError(f"{name}() needs vectors that reach everything, and these lie on one line or plane. They are not a basis")
    parts = np.linalg.solve(columns, values)
    drawing = Drawing(f"Vector {tuple_text(values)} with the coordinates {tuple_text(parts)}")
    at = np.zeros(len(values))
    for part, column, colour in zip(parts, columns.T, (RED, GREEN, VIOLET)):
        drawing.arrow(column, faint(colour))
        drawing.arrow(at + part * column, colour, at)
        at = at + part * column
    drawing.arrow(values, _check.colour(color, AMBER))
    return parts


def draw_svd(matrix, step=3, color=None):
    """Show the three steps of a matrix: turn, stretch along the axes, turn again. Gives U, the stretches and V transposed.

    It draws the circle of radius 1, or the sphere in 3D, and the vectors that end on its longest and shortest axis.
    The first turn never has a mirror. When the determinant is negative, the second one also mirrors.

    matrix: A 2x2 matrix, or a 3x3 matrix in a frame in 3D.
    step: From 0 for the circle to 3 for the matrix. Between whole numbers the step is in progress.
    color: Such as '#00ff00'.

    >>> draw_svd([[2, 1], [0, 1]], step=2)
    """
    shape("draw_svd", "a matrix does not turn and stretch a circle")
    name = "draw_svd"
    values = square_matrix(matrix, name)
    now = _check.number(step, f"{name}() step")
    if not 0 <= now <= 3:
        raise ValueError(f"{name}() step must be from 0 to 3, not {step}")
    left, sizes, right = np.linalg.svd(values)
    # Two signs are free. One of them makes the first turn a rotation
    if np.linalg.det(right) < 0:
        right[-1], left[:, -1] = -right[-1], -left[:, -1]
    if np.linalg.det(left) < 0 and sizes[-1] <= TINY * sizes[0]:
        left[:, -1] = -left[:, -1]
    first, second, third = (min(1.0, max(0.0, now - begin)) for begin in range(3))
    done = partway(left, third) @ ((1 - second) * np.eye(len(values)) + second * np.diag(sizes)) @ partway(right, first)
    drawing = Drawing(f"Singular values {' and '.join(map(text, sizes))}, after step {text(now)} of 3")
    drawing.lines([ring @ done.T for ring in _rings(len(values))], _check.colour(color))
    for direction, colour in zip(right, (AMBER, PINK, GREEN)):
        drawing.arrow(done @ direction, colour)
    return left, sizes, right


def draw_cross(a, b, color=None):
    """Draw the cross product of two vectors and the area that they span, in a frame in 3D. Gives the product.

    The product is at a right angle to both, and its length is the area.

    a: Three numbers.
    b: Three numbers.
    color: The color of the product, such as '#00ff00'.

    >>> draw_cross([2, 0, 0], [1, 2, 0])
    """
    shape("draw_cross", "a right angle is not one")
    name = "draw_cross"
    needs(3, name)
    first, second = vector(a, f"{name}() a", 3), vector(b, f"{name}() b", 3)
    product = np.cross(first, second)
    if np.linalg.norm(product) <= TINY * np.linalg.norm(first) * np.linalg.norm(second):
        product = np.zeros(3)
        _host.note(name, "gives 0, because the vectors are parallel and span no area")
    colour = _check.colour(color, AMBER)
    drawing = Drawing(f"Cross product {tuple_text(product)} of {tuple_text(first)} and {tuple_text(second)}")
    if product.any():
        drawing.patch(np.zeros(3), first, second, faint(colour, "60"))
        drawing.lines([[first, first + second, second]], colour)
    drawing.arrow(first, BLUE)
    drawing.arrow(second, PINK)
    drawing.arrow(product, colour)
    return product


#: `draw_projection` and `draw_coordinates` have an argument with the name `vector`
_vector = vector


def _latex(value):
    return f"{value + 0.0:.4g}"


def _polynomial(coefficients):
    """Such as `y = 2x + 1`, from the highest power down."""
    powers = range(len(coefficients) - 1, -1, -1)
    names = ["" if power == 0 else "x" if power == 1 else f"x^{power}" for power in powers]
    return "y = " + " + ".join(f"{text(value)}{name}" for value, name in zip(coefficients, names)).replace("+ −", "− ")


def _of_frame(values, function, what, size=None):
    """Rows that are vectors, as many numbers in each as the frame can show."""
    rows = _check.matrix(values, function)
    wanted = (2, 3) if size is None else (size,)
    if rows.shape[1] not in wanted:
        raise ValueError(f"{function}() needs {' or '.join(map(str, wanted))} numbers in each {what}, not {rows.shape[1]}")
    if rows.shape[1] > _host.dimension():
        raise ValueError(f"{function}() with three numbers in each {what} needs a frame in 3D")
    return rows


def _range_and_kernel(values):
    """Vectors of length 1 at right angles, as rows: for all that the matrix reaches, and for all that it maps to 0."""
    left, sizes, right = np.linalg.svd(values)
    rank = int(np.sum(sizes > ROUNDED * sizes[0])) if sizes[0] > 0 else 0
    return left.T[:rank], right[rank:]


def _kind_of(space):
    """A subspace in words."""
    count, size = space.shape
    return "only the origin" if count == 0 else "everything" if count == size else "a line" if count == 1 else "a plane"


def _space(drawing, space, colour):
    """A subspace: the origin, a line, a plane or everything."""
    count, size = space.shape
    if count == 0:
        drawing.dots(np.zeros(size), colour)
    elif count == 1:
        drawing.line(np.zeros(size), space[0], faint(colour, "90"))
    elif count == 2 and size == 2 and _host.dimension() == 3:
        drawing.plane(np.zeros(3), np.array([0.0, 0.0, 1.0]), colour, 5)
    elif count == 2 and size == 2:
        drawing.everything(faint(colour, "18"))
    elif count == 2:
        drawing.plane(np.zeros(3), np.cross(space[0], space[1]), colour, 5)


def _right_angle(drawing, corner, first, second, size=0.3):
    """The small square of a right angle."""
    most = 0.4 * min(np.linalg.norm(first), np.linalg.norm(second))
    one, two = (min(size, most) * unit(side) for side in (first, second))
    drawing.lines([[corner + one, corner + one + two, corner + two]], GREY)


def _lattice(size, most):
    """The ends of the lines of a grid with whole numbers."""
    steps = np.arange(-most, most + 1.0)
    others = np.stack(np.meshgrid(*[steps] * (size - 1), indexing="ij"), axis=-1).reshape(-1, size - 1)
    starts, ends = [], []
    for axis in range(size):
        starts.append(np.insert(others, axis, -most, axis=1))
        ends.append(np.insert(others, axis, most, axis=1))
    return np.concatenate(starts), np.concatenate(ends)


def _rings(size):
    """The circle of radius 1, or three circles of a sphere."""
    turn = np.linspace(0, 2 * np.pi, AROUND + 1)
    circle = np.stack([np.cos(turn), np.sin(turn)], axis=1)
    return [circle] if size == 2 else [np.insert(circle, axis, 0, axis=1) for axis in range(3)]


def _eigenspaces(values):
    """The real eigenvalues, each with vectors of length 1 at right angles that span its space, from the largest value down.

    Rounding splits a repeated eigenvalue into some that are near each other. Their mean is exact again. How far they
    can be from each other depends on the matrix: far, when it has fewer directions than eigenvalues.
    """
    scale = np.linalg.norm(values)
    if scale == 0:
        return [(0.0, np.eye(len(values)))]
    size = len(values)

    def space_of(value):
        _, sizes, right = np.linalg.svd(values - value * np.eye(size))
        return right[sizes <= TINY * scale]

    def error_of(value):
        # The angle between the vectors of the matrix and of its transpose says how much rounding moves the value
        rows, _, columns = np.linalg.svd(values - value * np.eye(size))
        angle = abs(rows[:, -1].conj() @ columns[-1].conj())
        return ROUNDED * scale / angle if angle > 0 else math.inf

    left = list(np.linalg.eigvals(values))
    errors = {value: error_of(value) for value in left}
    found = []
    while left:
        group = [value for value in left if abs(value - left[0]) <= min(errors[value], errors[left[0]], 1e-4 * scale)]
        mean = float(np.mean(group).real)
        # Both numbers of a complex pair are in the group, or none of them is real
        space = space_of(mean) if len(group) > 1 and abs(np.mean(group).imag) <= TINY * scale else []
        if len(space) == 0:
            group = left[:1]
            value = group[0]
            if abs(value.imag) <= TINY * scale:
                mean = float(value.real)
                # One direction always is there, and rounding may hide it
                space = np.linalg.svd(values - mean * np.eye(size))[2][-1:]
        if len(space) > 0:
            found.append((mean, np.array([(one if one[np.argmax(np.abs(one))] > 0 else -one) + 0.0 for one in space])))
        for value in group:
            left.remove(value)
    return sorted(found, key=lambda pair: -pair[0])


def _turn_and_stretch(values):
    """A matrix as a rotation and a symmetric stretch: gives a function of t for a part of the turn, and the stretch."""
    if len(values) == 2:
        (a, b), (c, d) = values
        along, up = a + d, c - b
        angle = math.atan2(up, along) if math.hypot(along, up) > 1e-12 * np.linalg.norm(values) else 0.0

        def turn(part):
            cos, sin = math.cos(part * angle), math.sin(part * angle)
            return np.array([[cos, -sin], [sin, cos]])

        return turn, turn(-1) @ values

    left, sizes, right = np.linalg.svd(values)
    sign = 1.0 if np.linalg.det(left) * np.linalg.det(right) > 0 else -1.0
    zero = sizes <= 1e-12 * sizes[0] if sizes[0] > 0 else np.ones(3, dtype=bool)
    if zero.any():
        # Where the matrix is 0 every turn is right, so this takes the smallest one
        count = int(zero.sum())
        first, _, second = np.linalg.svd(right[-count:] @ left[:, -count:])
        flip = np.ones(count)
        flip[-1] = np.sign(sign * np.linalg.det(first) * np.linalg.det(second))
        inner = np.eye(3)
        inner[-count:, -count:] = second.T @ np.diag(flip) @ first.T
        rotation = left @ inner @ right
        stretch = right.T @ np.diag(sizes) @ right
    else:
        rotation = left @ right
        stretch = right.T @ np.diag(sizes) @ right
        if sign < 0:
            # A mirror along one of the axes with the smallest stretch, the one that leaves the smallest turn
            weakest = right[sizes <= sizes[-1] * (1 + 1e-9)]
            inside = weakest @ rotation @ weakest.T
            axis = np.linalg.eigh(inside + inside.T)[1][:, 0] @ weakest
            mirror = np.eye(3) - 2 * np.outer(axis, axis)
            rotation, stretch = rotation @ mirror, mirror @ stretch
    axis, angle = _axis_and_angle(rotation)

    def turn(part):
        x, y, z = axis
        cross = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]])
        return np.eye(3) + math.sin(part * angle) * cross + (1 - math.cos(part * angle)) * cross @ cross

    return turn, stretch


def _axis_and_angle(rotation):
    """Through a quaternion, which is exact also near half a turn."""
    r = rotation
    # Four times the products of its numbers (w, x, y, z). The largest row has no small divisor
    products = np.array([
        [1 + r[0, 0] + r[1, 1] + r[2, 2], r[2, 1] - r[1, 2], r[0, 2] - r[2, 0], r[1, 0] - r[0, 1]],
        [r[2, 1] - r[1, 2], 1 + r[0, 0] - r[1, 1] - r[2, 2], r[1, 0] + r[0, 1], r[0, 2] + r[2, 0]],
        [r[0, 2] - r[2, 0], r[1, 0] + r[0, 1], 1 - r[0, 0] + r[1, 1] - r[2, 2], r[2, 1] + r[1, 2]],
        [r[1, 0] - r[0, 1], r[0, 2] + r[2, 0], r[2, 1] + r[1, 2], 1 - r[0, 0] - r[1, 1] + r[2, 2]],
    ])  # fmt: skip
    row = products[np.argmax(np.diag(products))]
    w, *axis = row / np.linalg.norm(row) * (1 if row[0] >= 0 else -1)
    size = np.linalg.norm(axis)
    return (np.array(axis) / size if size > 0 else np.array([0.0, 0.0, 1.0])), 2 * math.atan2(size, w)
