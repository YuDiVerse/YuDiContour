import type { Scene, SceneObject } from '../../core/board/scene'
import type { Camera } from '../../core/board/schema'
import type { Function2, Function3, Range } from '../../core/math/evaluate'
import { traceIsosurface } from '../../core/math/isosurface'
import { linesOf } from '../../core/math/lines'
import { meshSurface } from '../../core/math/surface'
import type { Vec3 } from '../../core/math/vec'

/**
 * What the examples of the start page draw, calculated here and not in Python, so that they move before Python has
 * loaded. `tests/sandbox/scenes.test.ts` compares them with the examples.
 */

const { cos, exp, sin, sqrt } = Math

const each2 = (f: (x: number, y: number) => number): Function2 => (x, y) => Float64Array.from(x, (value, at) => f(value, y[at]))
const each3 = (f: (x: number, y: number, z: number) => number): Function3 => (x, y, z) => Float64Array.from(x, (value, at) => f(value, y[at], z[at]))

const surface = (f: (x: number, y: number) => number, reach: number, cells: number): SceneObject => {
  const range: Range = [-reach, reach]
  return { type: 'mesh', source: 'plot_surface', grid: true, ...meshSurface(each2(f), { x: range, y: range, columns: cells, rows: cells }) }
}

const solid = (f: (x: number, y: number, z: number) => number, [x, y, z]: readonly [Range, Range, Range], cells: number): SceneObject =>
  ({ type: 'mesh', source: 'plot_implicit_3d', grid: true, ...traceIsosurface(each3(f), { x, y, z, cells: [cells, cells, cells] }) })

const curve = (points: readonly Vec3[], color: string): SceneObject => ({ type: 'curve', source: 'plot_parametric', color, ...linesOf([points], 3) })
const balls = (points: readonly Vec3[], size: number, color: string): SceneObject =>
  ({ type: 'points', dimension: 3, points: Float64Array.from(points.flat()), size, color })

const VIOLET = '#8b5cf6'

function network(momentum: number): Scene {
  const hill = (x: number, y: number, height: number, a: number, b: number, width: number) => height * exp(-((x - a) ** 2 + (y - b) ** 2) / width)
  const loss = (x: number, y: number) => 0.088 * (x * x + y * y) - hill(x, y, 0.8525, 1.15, -0.75, 0.75) - hill(x, y, 0.385, -1.2, 0.7, 0.55) +
    hill(x, y, 0.55, -0.35, -1.45, 0.6) + hill(x, y, 0.4125, 1.1, 1.5, 0.7)
  const [rate, steps, e] = [0.1, 150, 0.001]
  let [x, y, dx, dy] = [-2.2, 2, 0, 0]
  const above = (lift: number): Vec3 => [x, y, loss(x, y) + lift]
  const path = [above(0.04)]
  for (let step = 0; step < steps; step++) {
    dx = momentum * dx - (rate * (loss(x + e, y) - loss(x - e, y))) / (2 * e)
    dy = momentum * dy - (rate * (loss(x, y + e) - loss(x, y - e))) / (2 * e)
    ;[x, y] = [x + dx, y + dy]
    path.push(above(0.04))
  }
  return [surface(loss, 2.7, 100), curve(path, VIOLET), balls(path.filter((_, index) => index % 10 === 0), 8, VIOLET), balls([above(0.09)], 20, VIOLET)]
}

const MEANINGS: readonly { color: string; middle: Vec3; words: readonly string[] }[] = [
  { color: '#3b82f6', middle: [-1.75, -0.7, 0.55], words: ['water', 'agua', 'Wasser', 'вода'] },
  { color: '#ef5222', middle: [1.65, -0.95, 1.05], words: ['fire', 'fuego', 'Feuer', 'вогонь'] },
  { color: '#d6457f', middle: [0.35, 1.3, 2.05], words: ['love', 'amor', 'Liebe', 'любов'] },
  { color: '#b7791f', middle: [-1.1, 1, 1.95], words: ['light', 'luz', 'Licht', 'світло'] },
]
const PLACES: readonly Vec3[] = [[0, 0, 0], [0.66, 0.2, 0.2], [-0.3, -0.28, 0.46], [0.2, -0.4, -0.42]]

function words(languages: number): Scene {
  return MEANINGS.flatMap(({ color, middle: [x, y, z], words: list }): SceneObject[] => [
    { type: 'vector', start: [0, 0, 0], end: [0.86 * x, 0.86 * y, 0.86 * z], color },
    ...list.slice(0, languages).flatMap((word, index): SceneObject[] => {
      const place: Vec3 = [x + PLACES[index][0], y + PLACES[index][1], z + PLACES[index][2]]
      return [balls([place], 14, color), { type: 'formula', formula: `\\text{${word}}`, position: [place[0] + 0.12, place[1], place[2] + 0.14], size: 15 }]
    }),
  ])
}

const TIME_COLOURS = ['#8b5cf6', '#b04fc0', '#d6457f', '#ef5222', '#e07a1f', '#b7791f']

function lorenz(r: number): Scene {
  const speed = ([x, y, z]: Vec3): Vec3 => [10 * (y - x), x * (r - z) - y, x * y - (8 / 3) * z]
  const [dt, steps] = [0.01, 6000]
  let point: Vec3 = [1, 1, 20]
  const path: Vec3[] = []
  for (let step = 0; step < steps; step++) {
    const [a, b, c] = speed(point)
    const [p, q, s] = speed([point[0] + (a * dt) / 2, point[1] + (b * dt) / 2, point[2] + (c * dt) / 2])
    point = [point[0] + p * dt, point[1] + q * dt, point[2] + s * dt]
    path.push(point)
  }
  const part = steps / TIME_COLOURS.length
  return TIME_COLOURS.map((color, index) => curve(path.slice(index * part, (index + 1) * part), color))
}

function waves(distance: number): Scene {
  const rings = (x: number, y: number, middle: number) => {
    const away = sqrt((x - middle) ** 2 + y * y)
    return cos(4.4 * away) / (1 + 0.8 * away)
  }
  return [surface((x, y) => 0.42 * (rings(x, y, -distance / 2) + rings(x, y, distance / 2)), 3, 140)]
}

const torus = (thickness: number): Scene =>
  [solid((x, y, z) => (sqrt(x * x + y * y) - 1.35) ** 2 + z * z - thickness ** 2, [[-2.7, 2.7], [-2.7, 2.7], [-1.35, 1.35]], 70)]

const gyroid = (c: number): Scene =>
  [solid((x, y, z) => sin(x) * cos(y) + sin(y) * cos(z) + sin(z) * cos(x) - c, [[-4, 4], [-4, 4], [-4, 4]], 60)]

export interface Staged {
  /** Of the example. It has the title, the text and the range of the slider. */
  name: string
  /** The slider of the example that one can move here, and its name in words. */
  slider: string
  label: string
  camera: Camera
  make: (value: number) => Scene
}

const from = (position: Vec3, target: Vec3): Camera => ({ position, target })

export const STAGED: readonly Staged[] = [
  { name: 'network', slider: 'momentum', label: 'Momentum', camera: from([4, -5.6, 4.1], [0, 0, 0.1]), make: network },
  { name: 'words', slider: 'languages', label: 'Languages', camera: from([2.9, -4.7, 3.3], [0, 0, 1.25]), make: words },
  { name: 'lorenz', slider: 'r', label: 'Heat from below, r', camera: from([56, -50, 36], [0, 0, 25]), make: lorenz },
  { name: 'waves', slider: 'distance', label: 'Distance between them', camera: from([4.7, -6.6, 5.4], [0, 0, -0.55]), make: waves },
  { name: 'torus', slider: 'thickness', label: 'Thickness', camera: from([2.1, -4, 3.3], [0, 0, -0.1]), make: torus },
  { name: 'gyroid', slider: 'c', label: 'Balance of the halves', camera: from([10.8, -10.2, 7.2], [0, 0, -0.5]), make: gyroid },
]
