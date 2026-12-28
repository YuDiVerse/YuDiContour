import * as z from 'zod/mini'
import { byteLength, LIMITS } from './limits'

// Zod can compile its checks from text, which the security rules and a content policy forbid
z.config({ jitless: true })

const between = (min: number, max: number) => z.number().check(z.minimum(min), z.maximum(max))
const coordinate = between(-LIMITS.coordinate, LIMITS.coordinate)
const point3 = z.tuple([coordinate, coordinate, coordinate])
/** Records use it as a key, so it must not be a name that every object has, such as `constructor`. */
const id = z.string().check(z.regex(/^[A-Za-z0-9_-]{1,64}$/), z.refine(text => !(text in {}), 'is a name with a meaning of its own'))
const mode = z.enum(['2d', '3d'])
const gridStep = between(...LIMITS.gridStep)

/** Words of Python, and the names that the code of every frame sets itself. */
const TAKEN_NAMES = new Set(('False None True and as assert async await break class continue def del elif else except finally for ' +
  'from global if import in is lambda nonlocal not or pass raise return try while with yield ' +
  'math np linalg origin base_i base_j base_k basis_matrix space view camera').split(' '))

/** A number that the code uses by its name, and the slider that changes it. The name must be one that Python accepts. */
const parameterSchema = z.strictObject({
  name: z.string().check(
    z.regex(/^[A-Za-z_][A-Za-z0-9_]{0,39}$/),
    z.refine(name => !TAKEN_NAMES.has(name), 'is a word that Python or the frame already uses')),
  value: coordinate, min: coordinate, max: coordinate,
  step: between(1e-9, LIMITS.coordinate),
}).check(
  z.refine(({ min, max }) => min < max, 'needs a smallest value that is less than the largest one'),
  z.refine(({ value, min, max }) => value >= min && value <= max, 'has a value outside of its range'))

/** The point in the middle and the zoom. A frame shows it at its origin, and the board in the middle of the screen. */
const viewSchema = (zoom: readonly [number, number]) =>
  z.strictObject({ x: coordinate, y: coordinate, zoom: between(...zoom) })

export const cameraSchema = z.strictObject({
  position: point3, target: point3,
  /** Without perspective: parallel lines stay parallel. */
  isOrthographic: z.optional(z.boolean()),
}).check(
  z.refine(({ position, target }) => Math.hypot(...position.map((value, index) => value - target[index])) > 1e-9,
    'must not have its position at its target'))

/** A formula in Python for one number of the place, such as `u*cos(v)`. */
const mappingFormula = z.string().check(z.trim(), z.minLength(1), z.maxLength(LIMITS.mappingLength))
const range = z.tuple([coordinate, coordinate]).check(z.refine(([low, high]) => low < high, 'needs a start that is less than its end'))
const scale = coordinate.check(z.refine(value => Math.abs(value) >= 1e-12, 'must not be zero'))
const axes = <T extends z.ZodMiniType>(one: T) => z.array(one).check(z.minLength(2), z.maxLength(3))
const shownAs = {
  /** Straight axes in the place of bent ones: a coordinate lies at `shift + scale · coordinate`. */
  straight: z.optional(z.strictObject({ shift: axes(coordinate), scale: axes(scale) })),
  /** Also bends circles, right angles and other shapes that mean something else then. */
  bendsShapes: z.optional(z.literal(true)),
}

/** What the coordinates of a frame mean, see `core/math/coordinates.ts`. A frame without them has straight axes. */
const coordinatesSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('polar'), ...shownAs }),
  z.strictObject({ type: z.literal('logarithmic'), x: z.boolean(), y: z.boolean(), base: between(...LIMITS.logarithmBase), ...shownAs })
    .check(z.refine(({ x, y }) => x || y, 'needs an axis with a logarithm')),
  z.strictObject({ type: z.literal('cylindrical'), ...shownAs }),
  z.strictObject({ type: z.literal('spherical'), ...shownAs }),
  /** The place for the coordinates u, v and in 3D w. Only Python reads the formulas. */
  z.strictObject({
    type: z.literal('own'), x: mappingFormula, y: mappingFormula, z: z.optional(mappingFormula),
    /** For which coordinates the frame shows its grid. */
    u: range, v: range, w: z.optional(range), ...shownAs,
  }),
])

const FLAT = ['polar', 'logarithmic']
const SPATIAL = ['cylindrical', 'spherical']

/**
 * The origin, the base vectors and the border are in the coordinates of the parent, or of the board.
 * They have three components in 2D as well, so that changing the mode loses nothing.
 */
export const frameSchema = z.strictObject({
  id,
  name: z.optional(z.string().check(z.trim(), z.minLength(1), z.maxLength(LIMITS.frameNameLength))),
  parentId: z.nullable(id),
  mode,
  origin: point3,
  basis: z.tuple([point3, point3, point3]),
  bounds: z.strictObject({
    x: coordinate, y: coordinate,
    width: between(1e-9, LIMITS.coordinate), height: between(1e-9, LIMITS.coordinate),
  }),
  gridStep,
  /** Shows the unit square and the grid of the parent, so that one sees what the base vectors do. */
  showsBasis: z.optional(z.boolean()),
  view: viewSchema(LIMITS.frameZoom),
  camera: cameraSchema,
  code: z.string().check(z.refine(code => byteLength(code) <= LIMITS.codeBytes,
    `must not be larger than ${LIMITS.codeBytes / 1024} KB`)),
  parameters: z.array(parameterSchema).check(
    z.maxLength(LIMITS.parameters),
    z.refine(list => new Set(list.map(({ name }) => name)).size === list.length, 'must not have the same name twice')),
  coordinates: z.optional(coordinatesSchema),
}).check(z.refine(({ mode, coordinates }) => {
  if (!coordinates) return true
  const { type, straight } = coordinates
  const size = mode === '2d' ? 2 : 3
  return !(mode === '2d' ? SPATIAL : FLAT).includes(type) && (!straight || (straight.shift.length === size && straight.scale.length === size)) &&
    (coordinates.type !== 'own' || (coordinates.z !== undefined) === (size === 3) && (coordinates.w !== undefined) === (size === 3))
}, 'has coordinates that do not fit to its mode'))

export const settingsSchema = z.strictObject({
  name: z.string().check(z.trim(), z.minLength(1), z.maxLength(LIMITS.nameLength)),
  gridStep,
})

/** A text beside the board that leads through it. See `lesson.ts`. */
const lessonSchema = z.strictObject({
  steps: z.array(z.strictObject({
    title: z.string().check(z.minLength(1), z.maxLength(LIMITS.lessonTitle)),
    text: z.string().check(z.maxLength(LIMITS.lessonText)),
    /** New values for the sliders with these names, in every frame. */
    sliders: z.optional(z.record(z.string().check(z.maxLength(40)), coordinate)),
    /** The names of sliders that do nothing in this step, so the user does not see them. */
    hidden: z.optional(z.array(z.string().check(z.maxLength(40))).check(z.maxLength(LIMITS.parameters))),
    /** What the flat frames show. */
    view: z.optional(viewSchema(LIMITS.frameZoom)),
    /** The camera of the 3D frames. */
    camera: z.optional(cameraSchema),
  })).check(z.minLength(1), z.maxLength(LIMITS.lessonSteps)),
  /** The present step, from 0. */
  at: z.number().check(z.int(), z.minimum(0)),
}).check(z.refine(({ steps, at }) => at < steps.length, 'must be at a step that it has'))

/** The name of a table, a column or a file. Nobody has to see a sign that does nothing, or that turns the text around. */
const label = (longest: number) => z.string().check(z.trim(), z.minLength(1), z.maxLength(longest), z.regex(/^[^\p{Cc}\p{Cf}]*$/u))
/** The SHA-256 of a table as it is stored, see `packTable` in `core/data/packed.ts`. */
export const HASH = /^[0-9a-f]{64}$/

/** A table of data that the code of the frames can use. Its cells are not in the board, because they can be large. */
export const tableSchema = z.strictObject({
  name: label(LIMITS.tableName),
  hash: z.string().check(z.regex(HASH)),
  columns: z.array(z.strictObject({ name: z.string().check(z.minLength(1), z.maxLength(LIMITS.columnName)), kind: z.enum(['number', 'text']) })).check(z.minLength(1), z.maxLength(LIMITS.dataColumns)),
  rows: between(1, LIMITS.dataRows),
  /** As it is stored. */
  bytes: between(1, LIMITS.dataBytes),
})

/** The secret part of the address of a shared board: 144 random bits. */
export const LINK = /^[A-Za-z0-9_-]{24}$/

export const BOARD_FORMAT = 'yudimath-board'
export const BOARD_VERSION = 3

export const boardSchema = z.strictObject({
  format: z.literal(BOARD_FORMAT),
  version: z.literal(BOARD_VERSION),
  id,
  settings: settingsSchema,
  view: viewSchema(LIMITS.boardZoom),
  frames: z.array(frameSchema).check(z.maxLength(LIMITS.frames)),
  data: z.optional(z.array(tableSchema).check(
    z.maxLength(LIMITS.tables),
    z.refine(list => new Set(list.map(({ name }) => name)).size === list.length, 'must not have the same name twice'))),
  lesson: z.optional(lessonSchema),
  /** The shared board that this one is a copy of. */
  source: z.optional(z.strictObject({ link: z.string().check(z.regex(LINK)), title: settingsSchema.shape.name })),
})

export type Mode = z.infer<typeof mode>
export type Parameter = z.infer<typeof parameterSchema>
export type Settings = z.infer<typeof settingsSchema>
export type View = z.infer<ReturnType<typeof viewSchema>>
export type Camera = z.infer<typeof cameraSchema>
export type Coordinates = z.infer<typeof coordinatesSchema>
export type Frame = z.infer<typeof frameSchema>
export type LessonStep = z.infer<typeof lessonSchema>['steps'][number]
export type TableAbout = z.infer<typeof tableSchema>
export type Board = z.infer<typeof boardSchema>
