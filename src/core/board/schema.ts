import * as z from 'zod/mini'
import { parseColour } from './colour'
import { byteLength, LIMITS } from './limits'

// Zod can build its checks with `new Function`, which the security rules and a content policy forbid
z.config({ jitless: true })

const between = (min: number, max: number) => z.number().check(z.minimum(min), z.maximum(max))
const coordinate = between(-LIMITS.coordinate, LIMITS.coordinate)
const point3 = z.tuple([coordinate, coordinate, coordinate])
const id = z.string().check(z.regex(/^[A-Za-z0-9_-]{1,64}$/))
const mode = z.enum(['2d', '3d'])
const gridStep = between(...LIMITS.gridStep)

/** Words of Python, and the names that the code of every frame sets itself. */
const TAKEN_NAMES = new Set(('False None True and as assert async await break class continue def del elif else except finally for ' +
  'from global if import in is lambda nonlocal not or pass raise return try while with yield ' +
  'math np linalg origin base_i base_j base_k basis_matrix').split(' '))

/** A name that Python accepts, because the code of the frame uses it. */
const parameterSchema = z.strictObject({
  name: z.string().check(
    z.regex(/^[A-Za-z_][A-Za-z0-9_]{0,39}$/),
    z.refine(name => !TAKEN_NAMES.has(name), 'is a word that Python or the frame already uses')),
  value: coordinate,
})

/** The point in the middle and the zoom. A frame shows it at its origin, and the board in the middle of the screen. */
const viewSchema = (zoom: readonly [number, number]) =>
  z.strictObject({ x: coordinate, y: coordinate, zoom: between(...zoom) })

export const cameraSchema = z.strictObject({ position: point3, target: point3 }).check(
  z.refine(({ position, target }) => Math.hypot(...position.map((value, index) => value - target[index])) > 1e-9,
    'must not have its position at its target'))

/**
 * The origin, the base vectors and the border are in the coordinates of the parent, or of the board.
 * They have three components in 2D as well, so that changing the mode loses nothing.
 */
export const frameSchema = z.strictObject({
  id,
  parentId: z.nullable(id),
  mode,
  origin: point3,
  basis: z.tuple([point3, point3, point3]),
  bounds: z.strictObject({
    x: coordinate, y: coordinate,
    width: between(1e-9, LIMITS.coordinate), height: between(1e-9, LIMITS.coordinate),
  }),
  gridStep,
  view: viewSchema(LIMITS.frameZoom),
  camera: cameraSchema,
  code: z.string().check(z.refine(code => byteLength(code) <= LIMITS.codeBytes,
    `must not be larger than ${LIMITS.codeBytes / 1024} KB`)),
  parameters: z.array(parameterSchema).check(
    z.maxLength(LIMITS.parameters),
    z.refine(list => new Set(list.map(({ name }) => name)).size === list.length, 'must not have the same name twice')),
})

export const settingsSchema = z.strictObject({
  name: z.string().check(z.trim(), z.minLength(1), z.maxLength(LIMITS.nameLength)),
  gridStep,
})

export const BOARD_FORMAT = 'yudimath-board'
export const BOARD_VERSION = 1

export const boardSchema = z.strictObject({
  format: z.literal(BOARD_FORMAT),
  version: z.literal(BOARD_VERSION),
  id,
  settings: settingsSchema,
  view: viewSchema(LIMITS.boardZoom),
  frames: z.array(frameSchema).check(z.maxLength(LIMITS.frames)),
})

export type Mode = z.infer<typeof mode>
export type Parameter = z.infer<typeof parameterSchema>
export type Settings = z.infer<typeof settingsSchema>
export type View = z.infer<ReturnType<typeof viewSchema>>
export type Camera = z.infer<typeof cameraSchema>
export type Frame = z.infer<typeof frameSchema>
export type Board = z.infer<typeof boardSchema>

// What the code of a frame draws. It can be calculated again, so it is not part of the board.

/** Calculated points can be NaN or infinite where a function has no value. */
const value = z.custom<number>(input => typeof input === 'number')
const position = z.union([z.tuple([value, value]), z.tuple([value, value, value])])
const colour = z.string().check(z.refine(text => parseColour(text) === text, 'must be a colour such as #ff0000 or #ff000080'))
const formula = z.string().check(z.maxLength(LIMITS.codeBytes))
const count = z.optional(z.int().check(z.minimum(0)))
const drawn = { id: z.string(), color: colour }
const range = { xMin: value, xMax: value, yMin: value, yMax: value }

export const sceneObjectSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('vector'), ...drawn, start: position, end: position, label: z.optional(z.string()) }),
  z.strictObject({
    type: z.literal('function'), ...drawn, expression: z.optional(formula), xMin: value, xMax: value,
    points: z.optional(z.array(z.tuple([value, value]))), numPoints: count,
  }),
  z.strictObject({
    type: z.literal('parametric'), ...drawn, xFunc: formula, yFunc: formula, zFunc: z.optional(formula),
    is3D: z.optional(z.boolean()), tMin: value, tMax: value,
    points: z.optional(z.union([z.array(z.tuple([value, value])), z.array(z.tuple([value, value, value]))])),
    numPoints: count, isProgressive: z.optional(z.boolean()), cacheKey: z.optional(z.string()),
  }),
  z.strictObject({
    type: z.literal('implicit'), ...drawn, equation: formula, ...range,
    points: z.optional(z.array(z.tuple([value, value]))),
    numPoints: count, isProgressive: z.optional(z.boolean()), cacheKey: z.optional(z.string()),
  }),
  z.strictObject({
    type: z.literal('surface'), ...drawn, formula, ...range, resolution: count,
    vertices: z.optional(z.array(z.array(z.tuple([value, value, value])))),
  }),
  z.strictObject({
    type: z.literal('implicitSurface'), ...drawn, formula, ...range, zMin: value, zMax: value, resolution: count,
    vertices: z.optional(z.array(z.tuple([value, value, value]))), faces: z.optional(z.array(z.array(z.int()))),
  }),
  z.strictObject({
    type: z.literal('determinant'), ...drawn, dimension: z.union([z.literal(2), z.literal(3)]),
    vector1: position, vector2: position, vector3: z.optional(z.tuple([value, value, value])), determinant: z.optional(value),
  }),
  z.strictObject({ type: z.literal('formula'), ...drawn, formula, position, size: z.optional(z.number().check(z.positive())) }),
])

export type SceneObject = z.infer<typeof sceneObjectSchema>
export type SceneObjectOf<T extends SceneObject['type']> = Extract<SceneObject, { type: T }>

/** How many points an object has, for the limit of a run. */
export function pointCount(object: NewSceneObject): number {
  switch (object.type) {
    case 'function': case 'parametric': case 'implicit': return object.points?.length ?? 0
    case 'surface': return object.vertices?.reduce((sum, row) => sum + row.length, 0) ?? 0
    case 'implicitSurface': return object.vertices?.length ?? 0
    default: return 0
  }
}

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never
/** An object as a drawing function makes it, before it gets its id. */
export type NewSceneObject = DistributiveOmit<SceneObject, 'id'>
