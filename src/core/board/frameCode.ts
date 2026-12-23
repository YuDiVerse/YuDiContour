import type { Frame } from './schema'

/** Everything above this line belongs to the app and follows the frame. Everything below belongs to the user. */
export const MARKER = '# Everything above this line can be changed by the code generator'

const row = (values: readonly number[]) => `np.array([${values.join(', ')}])`

/** The part of the code that gives Python the origin, the base vectors and the parameters of the frame. */
function header({ mode, origin, basis, parameters }: Frame): string {
  const size = mode === '3d' ? 3 : 2
  const names = ['base_i', 'base_j', 'base_k'].slice(0, size)
  return [
    'import math',
    'import numpy as np',
    '',
    '# Coordinate frame definition',
    `origin = ${row(origin.slice(0, size))}  # Frame origin in parent coordinate system`,
    ...names.map((name, index) => `${name} = ${row(basis[index].slice(0, size))}  # Base ${name.slice(-1)} vector`),
    '',
    '# Base vectors matrix',
    `basis_matrix = np.column_stack([${names.join(', ')}])`,
    ...(parameters.length > 0 ? ['', '# Parameter sliders'] : []),
    ...parameters.map(({ name, value }) => `${name} = ${value}  # Parameter slider value`),
    '',
    MARKER,
  ].join('\n')
}

/** Shown in a new frame. It is part of the saved board, so each function has a few examples and not more. */
const HELP = String.raw`

# Predefined functions available:
# - draw(vector, color?) - Draw a vector from origin
#   Example: draw(np.array([2, 3]), color='#00ff00')
# - draw_points(points, color?, size?) - Draw points
#   Example: draw_points([[1, 2], [3, 1]], color='#f59e0b')
# - plot(formula, x_min, x_max, color?) - Plot a function
#   Example: plot('2*x + 1', x_min=-5, x_max=5, color='#ff00ff')
#   Example: plot(lambda x: x**2, x_min=-5, x_max=5)
# - plot_parametric(x_func, y_func, t_min, t_max, color?) - Plot a parametric curve
#   Example: plot_parametric('2*cos(t)', 'sin(t)', 0, 2*np.pi)  # Ellipse
#   Example: plot_parametric(lambda t: t*np.cos(t), lambda t: t*np.sin(t), 0, 4*np.pi)  # Spiral
# - plot_implicit(equation, x_min, x_max, y_min, y_max, color?) - Plot an implicit curve f(x, y) = 0
#   Example: plot_implicit('x**2 + y**2 - 16', -10, 10, -10, 10)  # Circle
#   Example: plot_implicit(lambda x, y: x**2 - y**2 - 1, -5, 5, -5, 5)  # Hyperbola
# - fill_determinant(matrix, color?) - Fill the parallelogram of the column vectors (visualizes determinant)
#   Example: fill_determinant(np.array([[2, 1], [1, 2]]), color='#ff000080')
# - show_formula(formula, location, color?, size?) - Display a LaTeX formula at [x, y]
#   Example: show_formula(r'\frac{a}{b}', [2, 2], color='#ff0000', size=20)
# - draw_matrix(matrix, location, color?, size?) - Display a matrix
#   Example: draw_matrix(np.array([[1, 2], [3, 4]]), [0, 0])
`

const HELP_3D = String.raw`
# In 3D, vectors and locations have three components, and matrices can be 3x3:
#   Example: draw(np.array([1, 2, 3]), color='#00ff00')
#   Example: fill_determinant(np.eye(3), color='#00ff0080')  # Parallelepiped
#   Example: plot_parametric(lambda t: [np.cos(t), np.sin(t), t], 0, 2*np.pi)  # Helix
#   Example: plot_surface(lambda x, y: x**2 + y**2, -5, 5, -5, 5, color='#3b82f6')  # Paraboloid
`

/** The code of a new frame. */
export const newFrameCode = (frame: Frame) => header(frame) + HELP + (frame.mode === '3d' ? HELP_3D : '')

/** The lines that `header` writes and that would hide the ones above them. They end in its own comments. */
const GENERATED = new RegExp([
  '^# (Coordinate frame definition|Base vectors matrix|Parameter sliders)$',
  '^origin = .*  # Frame origin in parent coordinate system$',
  '^base_[ijk] = .*  # Base [ijk] vector$',
  '^basis_matrix = np\\.column_stack\\(\\[base_i, base_j(, base_k)?\\]\\)$',
  '^\\w+ = \\S+  # Parameter slider value$',
].join('|'))

/**
 * The part that belongs to the user. Two codes with the same part differ only in what the app wrote.
 * The user may have deleted the marker. Then nothing says where their code starts, so all of it is
 * theirs, except the old lines of the app: they would come after the new ones and win.
 */
export function userPart(code: string): string {
  const marker = code.indexOf(MARKER)
  if (marker >= 0) return code.slice(marker + MARKER.length)
  return `\n${code.split('\n').filter(line => !GENERATED.test(line.trimEnd())).join('\n')}`
}

/** The code of the frame with a new part above the marker. */
export const updateFrameCode = (frame: Frame): string =>
  (frame.code.trim() ? header(frame) + userPart(frame.code) : newFrameCode(frame))
