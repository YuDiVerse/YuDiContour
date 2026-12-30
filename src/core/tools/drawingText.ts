import { LIMITS } from '../board/limits'
import { DRAWING_GROUPS } from '../code/drawing'
import { signatureOf, type DocumentedFunction } from '../code/reference'

/** What a model has to know to write code for a frame. The assistant gets it before the conversation, and the MCP server has a tool for it. */

/** So many arguments that an earlier function has too are not described again. */
const MANY = 4

function describe(one: DocumentedFunction, index: number, group: readonly DocumentedFunction[]): string {
  const same = (other: DocumentedFunction) => one.arguments.filter(({ name, text }) => text && other.arguments.some(their => their.name === name && their.text === text))
  const like = group.slice(0, index).find(other => same(other).length >= MANY)
  const known = like ? same(like) : []
  const list = [
    ...one.arguments.filter(argument => argument.text && !known.includes(argument)).map(({ name, standard, text }) => `  ${name}${standard === null || standard === 'None' ? '' : ` (usually ${standard})`}: ${text}`),
    ...(like ? [`  ${known.map(({ name }) => name).join(', ')}: as in ${like.name}`] : []),
  ]
  return [signatureOf(one), one.summary, ...one.details, ...list, ...one.examples.map(line => `  Example: ${line}`)].join('\n')
}

export const GROUP_TITLES = DRAWING_GROUPS.map(({ title }) => title)

/** `group`: the title of one group, or nothing for all of them. */
export const drawingText = (group?: string): string =>
  DRAWING_GROUPS.filter(({ title }) => group === undefined || title === group)
    .map(({ title, functions }) => `## ${title}\n\n${functions.map(describe).join('\n\n')}`).join('\n\n')

/** The groups that most questions need, or that were there first. The assistant asks for the details of the others. */
const ALWAYS = new Set(['Basics', 'Linear algebra', 'Calculus', 'Analytic geometry'])

/** What goes into each question of the assistant. Every function is in it, and the rarer ones have one line. */
export const shortDrawingText = (): string =>
  DRAWING_GROUPS.map(({ title, functions }) => (ALWAYS.has(title)
    ? drawingText(title)
    : `## ${title}\n\n${functions.map(one => `${signatureOf(one)}: ${one.summary}`).join('\n')}`)).join('\n\n')

/** The groups that have only their first lines there. */
export const SHORT_GROUPS = GROUP_TITLES.filter(title => !ALWAYS.has(title))

export const CODE_RULES = `- The code of a frame knows the functions below, np (NumPy) and math without an import, and the sliders of the frame by their names. scipy, sympy, pandas and sklearn can be imported. There is no matplotlib, no network and no file. The tables in the data of the board are dataset('their name').
- Every run starts with new variables and ends after ${LIMITS.runSeconds} seconds. A frame cannot use the variables of another one.
- A flat frame shows about 12 units across when you give no range, and one unit is as long on both axes. Say with x_range and y_range what has to be visible. In 3D the axis z points up.
- A formula is a text such as 'sin(a*x)' with the operators of Python: a power is x**2. It knows the variables of the plot, the sliders, pi, e, tau and the usual functions. Instead of a formula you can give a function, which gets a whole NumPy array at once.
- Colours are texts such as '#3b82f6'. Every colour has to be visible on a light and on a dark board, so use none that is nearly black or white. Good ones are #ef5222, #3b82f6, #0d9f6e, #8b5cf6, #d6457f and #b7791f.
- A frame inside another one with base_vectors shows another basis. Its code can use origin, base_i, base_j, base_k and basis_matrix.
- A frame can have other coordinates, and then every number and formula in its code means these: polar (r, theta) and logarithmic (x, y; log_axes, usually y, and base, usually 10) in 2D, cylindrical (r, theta, z) and spherical (r, theta, phi from the z axis) in 3D, or own (u, v, w), whose formulas say where a point lies. Curves bend with the grid, and arrows stay straight. draw((2, np.pi/4)) in polar ones is r = 2 at 45 degrees. plot('2*cos(2*theta)', 0, 2*np.pi) draws r over theta. plot_surface draws z over r and theta, or r over theta and phi. In own ones the last is the height.
- Values without a place there, such as the logarithm of 0, are left out with a warning. Circles, polygons and the like are an error unless bends_shapes is true. Such a frame cannot have frames inside.
- A movement says more than a slider when something happens step by step. The code describes it once, and the user plays it: v = draw([2, 1]), then play(v.to([1, 3]), v.color('#ef5222'), time=2), wait(0.5), play(fade_in(draw([1, 1]))) or play(change(lambda t: plot(f'sin(x + {t})', -5, 5), 0, 3)). A function that gives numbers needs a name for its drawing: with drawing() as area: and below it fill_determinant(...), then play(area.opacity(0.5)). What is drawn after a play appears when that one ends. The space itself can move too: play(space.to([[2, 1], [0, 1]])) or space.apply(matrix) carries everything that was drawn to where the matrix says, and space.keep(thing) leaves something in its place. In other coordinates space.straighten() and space.bend() go between straight axes and theirs. view.to([2, 1]), view.zoom(2), camera.turn(np.pi/2) and camera.to([1, 0, 0]) change how one looks at it. write(...) writes a formula or a curve from its start to its end, and a formula that becomes another one with f.to(show_formula(...)) moves its signs. Use no loop with time.sleep, because nobody sees a picture before the run ends.
- A run can draw up to ${LIMITS.objectsPerRun.toLocaleString('en')} objects.`
