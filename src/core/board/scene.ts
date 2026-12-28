import type { Lines } from '../math/lines'
import type { Mesh } from '../math/isosurface'
import type { Vec } from '../math/vec'
import { parseColour } from './colour'
import { LIMITS } from './limits'
import { SIGNS, type Sign } from './sign'
import type { Names } from '../text/changing'
import type { ShownMark } from '../text/marks'
import { FONTS, isLook, type FontName, type TextLook } from './text'

/**
 * What the code of a frame draws. It can be calculated again, so it is not part of the board. It comes
 * from the sandbox, where code of strangers runs, so the app checks it before it is used.
 */

interface FromCode {
  /** The line of the code that drew it, from 1. The object list uses it to change and delete the object. */
  line?: number
  /** What it shows, when one call draws several objects that belong together. All of them have the same text. */
  about?: string
  /** An animation brought it to its place. So its line of the code has other numbers, and one cannot move it by hand. */
  isPlayed?: true
  /** The line that drew what an animation has turned into this. Only the picture of a moment has it. */
  firstLine?: number
  /** The code said `space.keep`, so it stays where it is while an animation moves the space. Only the picture of a moment has it. */
  isKept?: true
}

interface Drawn extends FromCode {
  /** `#rrggbb`, or `#rrggbbaa` when it is transparent. */
  color: string
}

export interface VectorObject extends Drawn {
  type: 'vector'
  start: Vec
  end: Vec
}

/** The parallelogram or parallelepiped of the columns of a matrix. */
export interface DeterminantObject extends Drawn {
  type: 'determinant'
  dimension: 2 | 3
  /** The corner where the vectors start, when that is not the origin. */
  origin?: Vec
  vectors: Vec[]
  determinant: number
  /** For all of it, also its edges. */
  opacity?: number
}

export interface FormulaObject extends FromCode, TextLook {
  type: 'formula'
  /** LaTeX */
  formula: string
  /** What an animation does with its signs at this moment. Only `film.ts` writes these two. */
  marks?: readonly ShownMark[]
  into?: IntoFormula
}

/** A formula on its way to another one. `formula` of the object is the nearer one. */
export interface IntoFormula {
  from: Pick<FormulaObject, 'formula' | 'bold' | 'marks' | 'side'>
  to: Pick<FormulaObject, 'formula' | 'bold' | 'marks' | 'side'>
  part: number
  names?: Names
}

/** Words, which stand as they are. */
export interface WordsObject extends FromCode, TextLook {
  type: 'text'
  /** It can have more than one line. */
  text: string
  /** A longer line breaks here. It counts like the size. */
  width?: number
  italic?: true
  /** Without it, the one of the app, which is `sans`. */
  font?: FontName
  /** One of many names or numbers of a chart. Where they would lie on each other they get smaller, and then some are left out. */
  yields?: true
}

export type TextObject = FormulaObject | WordsObject

/** Single points in a flat array, `dimension` numbers for each. */
export interface PointsObject extends Drawn {
  type: 'points'
  dimension: 2 | 3
  points: Float64Array
  /** The diameter in pixels. */
  size: number
  /** Without it they are circles. */
  sign?: Sign
  /** Red, green, blue and the opacity of each point, when they do not all have `color`. */
  colors?: Uint8Array
}

/** A rectangle of coloured cells in the plane, such as a heat map. The first row has the lowest y. */
export interface CellsObject extends FromCode {
  type: 'cells'
  /** The lowest x and y. */
  corner: number[]
  /** The width and the height of all cells together. */
  size: number[]
  columns: number
  rows: number
  /** Red, green, blue and the opacity of each cell. */
  colors: Uint8Array
  /** A picture of cells that the coordinates bend, so its own cells are pixels. */
  isPicture?: true
}

/** What the colours and signs of a frame mean. It stands in a corner of the frame and does not move with its coordinates. */
export interface LegendObject extends FromCode {
  type: 'legend'
  title: string
  entries: { text: string; color: string; sign?: Sign }[]
  /** For colours that mean numbers: from the lowest to the highest, and the numbers that stand below them. */
  scale?: { colors: string[]; texts: string[] }
  /** What the axes mean. They stand at the ends of the axes instead. */
  axes?: string[]
}

/** Many vectors in a flat array: the start and the end of each, with `dimension` numbers. */
export interface ArrowsObject extends Drawn {
  type: 'arrows'
  dimension: 2 | 3
  points: Float64Array
}

/** Filled polygons in the plane. `points` has two numbers for each corner, and `ends` says after which corner a polygon ends. */
export interface AreaObject extends Drawn {
  type: 'area'
  /** It only ends because everything must. */
  endless?: true
  points: Float64Array
  ends: Uint32Array
}

export interface CurveObject extends Drawn, Lines {
  type: 'curve'
  /** `drawn`: Python made the points, so they stay the same after a zoom. */
  source: 'plot' | 'plot_parametric' | 'plot_implicit' | 'drawn'
  /** It only ends because everything must. */
  endless?: true
}

export interface MeshObject extends Mesh, FromCode {
  type: 'mesh'
  source: 'plot_surface' | 'plot_implicit_3d' | 'drawn'
  /** Without a colour it is coloured by height. */
  color?: string
  /** From 0 to 1, for one that is coloured by height. */
  opacity?: number
  /** Lines at round coordinates. */
  grid: boolean
}

/**
 * The bent grid of a frame with a mapping of its own. It is not a thing that the code drew, so lists and descriptions leave it out.
 */
export interface GridObject extends Lines {
  type: 'grid'
  line?: undefined
  about?: undefined
  /** For each line the coordinate that stays the same on it. */
  axes: Uint8Array
  /** Numbers at the lines, with their place and the coordinate that they belong to. */
  labels: { text: string; at: number[]; axis: number }[]
}

export type SceneObject =
  | GridObject | VectorObject | DeterminantObject | TextObject | PointsObject | ArrowsObject | AreaObject | CurveObject | MeshObject | CellsObject | LegendObject
export type Scene = readonly SceneObject[]
/** What the code drew. The grid of a frame is only there because of its coordinates. */
export type DrawnObject = Exclude<SceneObject, GridObject>
export const drawnOf = (scene: Scene): DrawnObject[] => scene.filter(object => object.type !== 'grid')
export type SceneObjectOf<T extends SceneObject['type']> = Extract<SceneObject, { type: T }>

/** How many points an object has, for the limit of a run. */
export function pointCount(object: SceneObject): number {
  if (object.type === 'curve' || object.type === 'points' || object.type === 'arrows' || object.type === 'grid') return object.points.length / object.dimension
  if (object.type === 'area') return object.points.length / 2
  // The code did not ask for the pixels of a picture, and they cost much less than points
  if (object.type === 'cells') return Math.ceil(object.columns * object.rows / (object.isPicture ? 10 : 1))
  return object.type === 'mesh' ? object.positions.length / 3 : 0
}

/** What MathJax gets for it. */
export const latexOf = ({ formula, bold }: Pick<FormulaObject, 'formula' | 'bold'>) => (bold ? `\\boldsymbol{${formula}}` : formula)

export const isText = (object: SceneObject): object is TextObject => object.type === 'formula' || object.type === 'text'

/** How many characters of LaTeX and words an object has, for the limit of a run. */
export const textLength = (object: SceneObject): number => (object.type === 'formula' ? object.formula.length : object.type === 'text' ? object.text.length : 0)

/** The memory of the large arrays, which a message can hand over without a copy. */
export function buffersOf(scene: Scene): ArrayBuffer[] {
  return scene.flatMap(object => {
    if (object.type === 'curve' || object.type === 'area') return [object.points.buffer, object.ends.buffer]
    if (object.type === 'points') return object.colors ? [object.points.buffer, object.colors.buffer] : [object.points.buffer]
    if (object.type === 'arrows') return [object.points.buffer]
    if (object.type === 'grid') return [object.points.buffer, object.ends.buffer, object.axes.buffer]
    if (object.type === 'cells') return [object.colors.buffer]
    return object.type === 'mesh' ? [object.positions.buffer, object.normals.buffer, object.triangles.buffer] : []
  }) as ArrayBuffer[]
}

export const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null
export const isAmount = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
/** `every` steps over the holes of an array, and a message can have some. Whatever comes after this check does not. */
export function areAll(values: readonly unknown[], isOne: (one: unknown) => boolean): boolean {
  for (let index = 0; index < values.length; index++) if (!isOne(values[index])) return false
  return true
}
export const isPoint = (value: unknown, sizes = [2, 3]): value is number[] =>
  Array.isArray(value) && sizes.includes(value.length) && areAll(value, isAmount)

/** A loop, because `every` is ten times slower on a million numbers. */
function areFinite(values: Float64Array): boolean {
  for (let index = 0; index < values.length; index++) if (!Number.isFinite(values[index])) return false
  return true
}

const CURVE_SOURCES: readonly unknown[] = ['plot', 'plot_parametric', 'plot_implicit', 'drawn'] satisfies CurveObject['source'][]
const MESH_SOURCES: readonly unknown[] = ['plot_surface', 'plot_implicit_3d', 'drawn'] satisfies MeshObject['source'][]

/** Points in parts, each of which ends after another point than the one before. */
function areParts({ points, ends }: Record<string, unknown>, dimension: number): boolean {
  if (!(points instanceof Float64Array && ends instanceof Uint32Array)) return false
  let last = 0
  for (const end of ends) {
    if (end <= last) return false
    last = end
  }
  return points.length === last * dimension && areFinite(points)
}

const isMark = (value: unknown) => value === undefined || value === true

const isCurve = (value: Record<string, unknown>) =>
  CURVE_SOURCES.includes(value.source) && isMark(value.endless) && (value.dimension === 2 || value.dimension === 3) && areParts(value, value.dimension)

const isGrid = ({ dimension, axes, labels, ...value }: Record<string, unknown>) =>
  (dimension === 2 || dimension === 3) && areParts(value, dimension) && axes instanceof Uint8Array && axes.length === (value.ends as Uint32Array).length &&
  axes.every(axis => axis < dimension) && Array.isArray(labels) && labels.length <= LIMITS.gridLabels &&
  areAll(labels, one => isObject(one) && isShortText(one.text) && isPoint(one.at, [dimension]) && [0, 1, 2].slice(0, dimension).includes(one.axis as number))

const isArrows = ({ dimension, points }: Record<string, unknown>) =>
  (dimension === 2 || dimension === 3) && points instanceof Float64Array && points.length % (2 * dimension) === 0 && areFinite(points)

const isSign = (value: unknown) => value === undefined || (SIGNS as readonly unknown[]).includes(value)

function isPoints({ dimension, points, size, sign, colors }: Record<string, unknown>): boolean {
  return (dimension === 2 || dimension === 3) && isAmount(size) && size > 0 && isSign(sign) &&
    points instanceof Float64Array && points.length % dimension === 0 && areFinite(points) &&
    (colors === undefined || (colors instanceof Uint8Array && colors.length === (4 * points.length) / dimension))
}

const isCount = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) > 0

const isCells = ({ corner, size, columns, rows, colors, isPicture }: Record<string, unknown>) =>
  isPoint(corner, [2]) && isPoint(size, [2]) && size.every(value => value > 0) && isCount(columns) && isCount(rows) &&
  colors instanceof Uint8Array && colors.length === 4 * columns * rows && isMark(isPicture)

/** Python counts characters. Some, such as an emoji, are two units of a text here. */
const isShortText = (value: unknown) => typeof value === 'string' && value.length <= 2 * LIMITS.legendText && [...value].length <= LIMITS.legendText
const areOf = (value: unknown, most: number, isOne: (one: unknown) => boolean) => Array.isArray(value) && value.length <= most && areAll(value, isOne)
export const isColour = (value: unknown) => typeof value === 'string' && parseColour(value) === value

const isLegend = ({ title, entries, scale, axes }: Record<string, unknown>) =>
  (axes === undefined || areOf(axes, 3, isShortText)) &&
  isShortText(title) && areOf(entries, LIMITS.legendEntries, one => isObject(one) && isShortText(one.text) && isColour(one.color) && isSign(one.sign)) &&
  (scale === undefined || (isObject(scale) && areOf(scale.colors, LIMITS.legendColours, isColour) && areOf(scale.texts, LIMITS.legendEntries, isShortText)))

/** Nothing, or a number from 0 to 1. */
export const isPart = (value: unknown) => value === undefined || (isAmount(value) && value >= 0 && value <= 1)

/** What only an animation writes does not come from the sandbox. */
const isAtRest = ({ marks, into, written }: Record<string, unknown>) => marks === undefined && into === undefined && written === undefined

function isMesh({ source, positions, normals, triangles, grid, opacity }: Record<string, unknown>): boolean {
  if (typeof grid !== 'boolean' || !isPart(opacity)) return false
  if (!MESH_SOURCES.includes(source)) return false
  if (!(positions instanceof Float64Array && normals instanceof Float64Array && triangles instanceof Uint32Array)) return false
  if (positions.length % 3 !== 0 || normals.length !== positions.length || triangles.length % 3 !== 0) return false
  const count = positions.length / 3
  // A closed surface has two triangles for each point
  if (triangles.length > 9 * count) return false
  for (let index = 0; index < triangles.length; index++) if (triangles[index] >= count) return false
  return areFinite(positions) && areFinite(normals)
}

function isSceneObject(value: unknown): value is SceneObject {
  if (!isObject(value)) return false
  if ([value.line, value.firstLine].some(line => line !== undefined && !(Number.isSafeInteger(line) && (line as number) > 0))) return false
  if (value.about !== undefined && !(typeof value.about === 'string' && value.about.length <= LIMITS.aboutLength)) return false
  if (!isMark(value.isPlayed) || !isMark(value.isKept)) return false
  const needsNoColour = value.type === 'formula' || value.type === 'text' || value.type === 'mesh' || value.type === 'cells' || value.type === 'legend' || value.type === 'grid'
  if (!(needsNoColour && value.color === undefined) && !isColour(value.color)) return false
  switch (value.type) {
    case 'vector':
      return isPoint(value.start) && isPoint(value.end, [value.start.length])
    case 'determinant': {
      const { dimension, origin, vectors, determinant, opacity } = value
      return (dimension === 2 || dimension === 3) && isAmount(determinant) && isPart(opacity) && (origin === undefined || isPoint(origin, [dimension])) &&
        Array.isArray(vectors) && vectors.length === dimension && areAll(vectors, vector => isPoint(vector, [dimension]))
    }
    case 'formula':
      return typeof value.formula === 'string' && value.formula.length <= LIMITS.formulaLength && isAtRest(value) && isLook(value, isPoint, isColour)
    case 'text':
      return typeof value.text === 'string' && value.text.length <= LIMITS.formulaLength && isAtRest(value) && isLook(value, isPoint, isColour) &&
        (value.width === undefined || (isAmount(value.width) && value.width > 0)) && isMark(value.italic) && isMark(value.yields) &&
        (value.font === undefined || (FONTS as readonly unknown[]).includes(value.font))
    case 'points': return isPoints(value)
    case 'arrows': return isArrows(value)
    case 'area': return areParts(value, 2) && isMark(value.endless)
    case 'curve': return isCurve(value)
    case 'mesh': return isMesh(value)
    case 'cells': return isCells(value)
    case 'legend': return isLegend(value)
    case 'grid': return isGrid(value)
    default: return false
  }
}

/** True when the value is a scene within the limits, whatever the sandbox sent. */
export function isScene(value: unknown): value is Scene {
  if (!Array.isArray(value) || value.length > LIMITS.objectsPerRun || !areAll(value, isSceneObject)) return false
  const scene = value as Scene
  return scene.reduce((sum, object) => sum + pointCount(object), 0) <= LIMITS.pointsPerRun &&
    scene.reduce((sum, object) => sum + textLength(object), 0) <= LIMITS.textCharacters
}
