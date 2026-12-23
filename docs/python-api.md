# Drawing with Python

The code of a frame has these functions without an import. It also has NumPy as `np`, `math`, and the parameters of the frame as variables. The functions are in `sandbox/python/yudimath`. Phase 7 replaces this page with one made from their docstrings.

| Function | Draws |
|---|---|
| `draw([2, 1])` | A vector from the origin, in 2D or 3D |
| `draw_points([[1, 2], [3, 1]])` | Points. `size` is the diameter in pixels. In 2D or 3D |
| `plot('sin(x)', -5, 5)` | The graph `y = f(x)` |
| `plot_parametric('cos(t)', 'sin(t)', 0, 2*np.pi)` | A curve with the parameter t. A third function makes it a curve in 3D |
| `plot_implicit('x**2 + y**2 - 4', -3, 3, -3, 3)` | The curve `f(x, y) = 0` |
| `plot_surface('sin(x)*cos(y)', -5, 5, -5, 5)` | The surface `z = f(x, y)` |
| `plot_implicit_3d('x**2 + y**2 + z**2 - 4', -3, 3, -3, 3, -3, 3)` | The surface `f(x, y, z) = 0` |
| `fill_determinant([[2, 1], [0, 1]])` | The area or volume that the columns of a matrix span |
| `show_formula(r'\frac{a}{b}', [2, 2])` | A LaTeX formula at a point |
| `draw_matrix([[1, 2], [3, 4]], [0, 0])` | A matrix at a point |

Every function takes `color`, for example `'#ff0000'`, or `'#ff000080'` for a transparent one. `show_formula` and `draw_matrix` take `size`, the height of the text in pixels. Without a colour they use the one of the theme.

`plot_surface` and `plot_implicit_3d` show the height by colour when they have no `color`. `grid=False` leaves out the lines on the surface.

In a 3D frame, z points up. Things with two coordinates, such as `draw([2, 1])` or `plot('sin(x)')`, lie in the plane z = 0. A 2D frame shows points, vectors and curves with three coordinates from above. Surfaces need a 3D frame, and are an error with a message in a 2D one.

A formula can have up to 5,000 characters and 10 levels, such as fractions in fractions. It cannot define commands with `\newcommand` or `\def`.

## Functions and formulas

A curve or surface needs a function or a formula as text.

- **A function**, such as `lambda x: np.sin(x)`, is called with a whole NumPy array. If it cannot take one, it is called once for each value, which is much slower. `plot_parametric` also takes one function that returns `[x, y]` or `[x, y, z]`.
- **A formula**, such as `'sin(a*x)'`, uses the operators of Python, so a power is `**`. It knows the variables of the plot, the parameters of the frame, `pi`, `e`, `tau`, and the usual functions. `sin`, `np.sin` and `math.sin` mean the same, and so do `asin` and `arcsin`. Other names are an error with a message.

## Resolution

`resolution` is the number of cells along each side of the range.

| Function | Normal | Most |
|---|---|---|
| `plot_implicit` | 200 | 1000 |
| `plot_surface` | 100 | 500 |
| `plot_implicit_3d` | 50 | 120 |

`plot` and `plot_parametric` need none. They take more points where the curve bends, and sample again after a zoom. After a zoom `plot_implicit` puts its cells on the visible part, so it shows more detail too.

A detail smaller than one cell can be missed. A place where the function touches zero without a change of sign, such as `(x - y)**2`, is not drawn, and the app says so when it finds one.

## Breaks

Curves and surfaces have a gap at a pole, at a jump and where the function has no value. When a curve has more poles than a screen can show, such as `tan(1/x)` near 0, a part is left out and the app says so.

## Runs

Every run starts with new variables. It ends after 10 seconds or with the Stop button. `import scipy`, `sympy`, `pandas` and `sklearn` download the package at the first use.
