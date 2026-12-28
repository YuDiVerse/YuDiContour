import { parseColour } from '../board/colour'
import { hasGround } from '../board/coordinates'
import type { Mode } from '../board/schema'
import { CORNERS, FONTS, SIDES } from '../board/text'
import { axisNames, startValues, type AxisNames, type FrameAxes } from './axes'
import { partsOf, pythonText, rawText, readCall, writeCall, type Argument, type Call } from './call'
import { textForForm, toPython, toValue, type Formula } from './formula'

/**
 * The forms for people who do not write Python. Each one writes one ordinary line of code, and reads such
 * a line back, so that a form can also change what is there. The interface only shows the fields.
 */

export const BUILDERS = ['vector', 'function', 'curve', 'surface', 'matrix', 'text'] as const
export type BuilderName = typeof BUILDERS[number]

/** What the user typed. Every value is a text, also while it is not a number yet. */
export interface Form {
  builder: BuilderName
  /** One of the ways of a builder, for example a curve from an equation. */
  way: string
  values: Readonly<Record<string, string>>
  /** Of a matrix, one list for each row. */
  matrix: readonly (readonly string[])[]
  /** `#rrggbb`. Null: a surface that shows its height by colour, or text in the colour of the theme. */
  color: string | null
  /** Arguments that the form does not show, such as `resolution=300`. They stay as they are. */
  rest: Readonly<Record<string, string>>
}

export interface Field {
  name: string
  label: string
  /** `text` are plain words, and `latex` is written as LaTeX. */
  kind: 'number' | 'formula' | 'text' | 'latex'
  /** For a formula. */
  variables?: readonly string[]
  /** The name that may stand on the left of a formula. */
  result?: string
}

/** The two ends of a range, which the form shows in one row. */
export interface Range {
  /** `x`, `y` and `z` are the variables of a graph or the coordinates of an equation, which can have other names in the frame. */
  variable: string
  from: string
  to: string
}

/** The names in the frame, and those of a graph in the order in which it uses them. */
interface Axes extends AxisNames { mode: Mode }
const axesOf = (frame: FrameAxes): Axes => ({ ...axisNames(frame), mode: frame.mode })
/** What forms have in common, whatever the frame is. */
const USUAL: FrameAxes = { mode: '3d' }

interface Way {
  label: string
  /** The function of Python. */
  call: string
  fields(axes: Axes): readonly Field[]
  ranges: readonly Range[]
  /** What the fields have in a new form. */
  start: Readonly<Record<string, string>>
  /** Null when there is always a colour. Otherwise what the picture has without one. */
  noColor: string | null
  /** It is a text, with a place and a look. See `LOOK`. */
  isText?: true
}

const range = (variable: string): Range => ({ variable, from: `${variable}Min`, to: `${variable}Max` })
const [T, X, Y, Z] = ['t', 'x', 'y', 'z'].map(range)
const ends = (min: string, max: string, ...ranges: Range[]) => Object.fromEntries(ranges.flatMap(({ from, to }) => [[from, min], [to, max]]))
const number = (name: string, label = name): Field => ({ name, label, kind: 'number' })
const formula = (name: string, label: string, variables: string[], result?: string): Field => ({ name, label, kind: 'formula', variables, result })

const LETTERS = ['x', 'y', 'z'] as const
const point = ({ shown }: Axes) => shown.map((name, axis) => number(LETTERS[axis], name))
/** The point where a vector starts. */
export const STARTS = ['startX', 'startY', 'startZ'] as const
const start = ({ shown }: Axes) => shown.map((name, axis) => number(STARTS[axis], name))
/** The height of a graph over the other coordinates. */
const height = ({ shown, code, order }: Axes) => {
  const result = shown[order.at(-1)!]
  return [formula('formula', `${result} =`, order.slice(0, -1).map(axis => code[axis]), result)]
}
const equation = ({ code }: Axes) => [formula('formula', 'Equation', [...code])]

/** Where a text can be, besides a point. */
export const PLACES = ['point', ...CORNERS] as const
export const FORM_SIDES = ['free', ...SIDES] as const
export const PLANES = ['xy', 'xz', 'yz'] as const

/** What the fields for the place and the look of a text have when the code does not say it. An empty one is not written. */
const LOOK = {
  place: 'point', side: 'below right', distance: '', size: '', bold: '', italic: '', font: 'sans', fixed: '', width: '', turn: '', background: '', border: '', opacity: '', plane: '',
} as const
const LOOK_NUMBERS = ['size', 'width', 'distance', 'turn', 'opacity'] as const
/** Those that are on or off, or have a usual value of the app. */
const LOOK_SWITCHES: readonly string[] = ['bold', 'italic', 'fixed', 'background', 'border']
/** A formula has its own letters, and it cannot wrap. */
const ONLY_FOR_WORDS: readonly string[] = ['italic', 'font', 'width']
/** Without a point they mean nothing. */
const ONLY_AT_POINT: readonly string[] = ['side', 'distance', 'plane']

export const WAYS: { readonly [B in BuilderName]: Readonly<Record<string, Way>> } = {
  vector: {
    vector: {
      label: 'Vector', call: 'draw', ranges: [], noColor: null,
      fields: axes => [...point(axes), ...start(axes)],
      start: { x: '2', y: '1', z: '1', startX: '0', startY: '0', startZ: '0' },
    },
  },
  function: {
    graph: {
      label: 'Function', call: 'plot', ranges: [X], noColor: null,
      fields: height,
      start: { formula: 'sin(x)', ...ends('-5', '5', X) },
    },
  },
  curve: {
    path: {
      label: 'Path', call: 'plot_parametric', ranges: [T], noColor: null,
      fields: ({ shown }) => shown.map((name, axis) => formula(LETTERS[axis], `${name} =`, ['t'], name)),
      start: { x: '2cos(t)', y: '2sin(t)', z: 't/3', tMin: '0', tMax: '2π' },
    },
    equation: {
      label: 'Equation', call: 'plot_implicit', ranges: [X, Y], noColor: null,
      fields: equation,
      start: { formula: 'x² + y² = 4', ...ends('-5', '5', X, Y) },
    },
  },
  surface: {
    height: {
      label: 'Height', call: 'plot_surface', ranges: [X, Y], noColor: 'By height',
      fields: height,
      start: { formula: 'sin(x)·cos(y)', ...ends('-5', '5', X, Y) },
    },
    equation: {
      label: 'Equation', call: 'plot_implicit_3d', ranges: [X, Y, Z], noColor: 'By height',
      fields: equation,
      start: { formula: 'x² + y² + z² = 9', ...ends('-4', '4', X, Y, Z) },
    },
  },
  matrix: {
    area: {
      label: 'Area', call: 'fill_determinant', ranges: [], noColor: null,
      fields: () => [], start: {},
    },
    numbers: {
      label: 'Numbers', call: 'draw_matrix', ranges: [], noColor: 'Colour of text', isText: true,
      fields: point,
      start: { ...LOOK, x: '1', y: '3', z: '0' },
    },
  },
  text: {
    words: {
      label: 'Words', call: 'show_text', ranges: [], noColor: 'Colour of text', isText: true,
      fields: axes => [{ name: 'text', label: 'Words', kind: 'text' }, ...point(axes)],
      start: { ...LOOK, side: 'free', text: 'A point', x: '1', y: '1', z: '1' },
    },
    formula: {
      label: 'Formula', call: 'show_formula', ranges: [], noColor: 'Colour of text', isText: true,
      fields: axes => [{ name: 'latex', label: 'Formula', kind: 'latex' }, ...point(axes)],
      start: { ...LOOK, side: 'free', latex: 'a^2 + b^2 = c^2', x: '1', y: '1', z: '1' },
    },
  },
}

export const wayOf = ({ builder, way }: Pick<Form, 'builder' | 'way'>): Way => WAYS[builder][way]

/** The fields that the form shows now. A text in a corner has no point, and a start that the form cannot read stays as it is. */
export const fieldsOf = (form: Pick<Form, 'builder' | 'way' | 'values' | 'rest'>, frame: FrameAxes): readonly Field[] => {
  const way = wayOf(form)
  const fields = way.fields(axesOf(frame))
  if (form.builder === 'vector' && form.rest.start !== undefined) return fields.filter(({ name }) => !isStart(name))
  return way.isText && form.values.place !== 'point' ? fields.filter(({ kind }) => kind !== 'number') : fields
}

/** The ranges of a form with the names that they have in this frame. */
export function rangesOf(form: Pick<Form, 'builder' | 'way'>, frame: FrameAxes): readonly (Range & { name: string })[] {
  const { shown, order } = axisNames(frame)
  const isGraph = form.builder === 'function' || (form.builder === 'surface' && form.way === 'height')
  return wayOf(form).ranges.map(range => {
    const axis = (LETTERS as readonly string[]).indexOf(range.variable)
    return { ...range, name: axis < 0 ? range.variable : shown[isGraph ? order[axis] : axis] }
  })
}

/** The frames that can show it. Python says the same when code tries something else. */
export function modesFor({ builder, way }: Pick<Form, 'builder' | 'way'>): readonly Mode[] {
  if (builder === 'surface') return ['3d']
  return builder === 'function' || (builder === 'curve' && way === 'equation') ? ['2d'] : ['2d', '3d']
}

export const isStart = (name: string) => (STARTS as readonly string[]).includes(name)

/** What each click says. Empty: this form asks for no place, or nobody but Python knows the places of this frame. */
export function clicksOf(form: Pick<Form, 'builder' | 'way' | 'values'>, { mode, coordinates }: FrameAxes): readonly string[] {
  if (!hasGround(coordinates)) return []
  if (form.builder === 'vector') return ['where the vector starts', 'where it points']
  if (wayOf(form).isText) return form.values.place === 'point' ? ['where it stands'] : []
  if (form.builder !== 'matrix' || coordinates) return []
  return ['first', 'second', 'third'].slice(0, mode === '2d' ? 2 : 3).map(which => `where the ${which} column points`)
}

const identity = (size: number) => Array.from({ length: size }, (_, row) => Array.from({ length: size }, (_, column) => (row === column ? '1' : '0')))

/** `frame` is where it will be drawn, because a good example depends on what the coordinates are. */
export function startForm(builder: BuilderName, color: string, way = Object.keys(WAYS[builder])[0], frame: FrameAxes = USUAL): Form {
  const { start, noColor } = WAYS[builder][way]
  const own = startValues(frame, `${builder} ${way}`)
  const { coordinates } = frame
  // An arrow from 0 has no place on a logarithmic axis
  const from: Record<string, string> = builder === 'vector' && coordinates?.type === 'logarithmic' ? { startX: String(Number(coordinates.x)), startY: String(Number(coordinates.y)) } : {}
  return {
    builder, way, values: { ...start, ...own, ...from }, matrix: [['2', '1'], ['0', '1']], color: noColor === null ? color : null,
    rest: {},
  }
}

/** The same form with another way. What both have stays. */
export function changeWay(form: Form, way: string, color: string, frame: FrameAxes = USUAL): Form {
  const next = startForm(form.builder, form.color ?? color, way, frame)
  return { ...next, matrix: way === 'area' ? squareOf(form.matrix) : form.matrix, values: { ...next.values, ...sharedValues(form, way, frame) } }
}

/** Ranges mean the same in both ways of a surface with straight axes, and so do the place and the look of a text. Formulas do not. */
function sharedValues({ builder, values }: Form, way: string, { coordinates }: FrameAxes) {
  const { ranges, isText } = WAYS[builder][way]
  if (!isText && coordinates) return {}
  const names = isText ? [...Object.keys(LOOK), 'x', 'y', 'z'] : ranges.flatMap(({ from, to }) => [from, to])
  return Object.fromEntries(names.filter(name => name in values).map(name => [name, values[name]]))
}

/** `fill_determinant` needs two or three vectors with as many numbers. */
const squareOf = (matrix: Form['matrix']) => {
  const size = Math.min(3, Math.max(2, matrix.length))
  return resizeMatrix(matrix, size, size)
}

/** Keeps the numbers that still have a place. New ones come from the unit matrix. */
export const resizeMatrix = (matrix: Form['matrix'], rows: number, columns: number): string[][] => {
  const fresh = identity(Math.max(rows, columns))
  return Array.from({ length: rows }, (_, row) => Array.from({ length: columns }, (_, column) => matrix[row]?.[column] ?? fresh[row][column]))
}

export interface Written {
  /** Null while something is wrong. */
  line: string | null
  /** By the name of the field, or `row,column` of a matrix. */
  problems: Readonly<Record<string, string>>
  /** Names that a slider could have. */
  unknown: readonly string[]
}

export function writeForm(form: Form, frame: FrameAxes, sliders: readonly string[]): Written {
  const way = wayOf(form)
  const problems: Record<string, string> = {}
  const unknown = new Set<string>()
  const read = (name: string, { code, unknown: names, problem }: Formula) => {
    if (problem) problems[name] = problem
    else if (names.length > 0) problems[name] = `${names.join(' and ')} ${names.length > 1 ? 'have' : 'has'} no value yet.`
    names.forEach(one => unknown.add(one))
    return code
  }
  // Without a start it is the origin
  const valueOf = (name: string) => read(name, toValue(form.values[name]?.trim() || (isStart(name) ? '0' : ''), sliders))

  const fields = fieldsOf(form, frame)
  const written = (name: string, kind: 'text' | 'latex') => {
    const text = form.values[name] ?? ''
    if (!text.trim()) problems[name] = kind === 'text' ? 'Write some words.' : 'Write a formula.'
    return kind === 'text' ? pythonText(text) : rawText(text.replaceAll('\n', ' '))
  }
  const codes = fields.map(({ name, kind, variables = [], result }) => (kind === 'number'
    ? valueOf(name)
    : kind !== 'formula' ? written(name, kind) : pythonText(read(name, toPython(form.values[name] ?? '', { variables, sliders, result })))))
  const limits = rangesOf(form, frame).flatMap(({ name, from, to }) => {
    const [low, high] = [valueOf(from), valueOf(to)]
    if (!problems[from] && !problems[to] && Number(low) >= Number(high)) problems[to] = `The end of ${name} must be larger than its start.`
    return [low, high]
  })

  let positional = [...codes, ...limits]
  const named: Record<string, string> = {}
  if (form.builder === 'vector') {
    const [tip, from] = [codes.filter((_, index) => !isStart(fields[index].name)), codes.filter((_, index) => isStart(fields[index].name))]
    positional = [`[${tip.join(', ')}]`]
    if (from.some(code => code !== '0')) named.start = `[${from.join(', ')}]`
  }
  const numbers = codes.filter((_, index) => fields[index].kind === 'number')
  const place = numbers.length > 0 ? `[${numbers.join(', ')}]` : pythonText(form.values.place ?? '')
  if (form.builder === 'text') positional = [codes[0], place]
  if (form.builder === 'matrix') {
    const rows = form.matrix.map((row, index) => `[${row.map((value, column) => read(`${index},${column}`, toValue(value, sliders))).join(', ')}]`)
    positional = [`[${rows.join(', ')}]`, ...(way.isText ? [place] : [])]
  }
  const look = way.isText ? writeLook(form, frame.mode, valueOf) : {}
  const line = writeCall(way.call, positional, { color: form.color === null ? undefined : pythonText(form.color), ...look, ...named, ...form.rest })
  return { line: Object.keys(problems).length > 0 ? null : line, problems, unknown: [...unknown] }
}

function writeLook({ way, values }: Form, mode: Mode, valueOf: (name: string) => string): Record<string, string> {
  const isAtPoint = values.place === 'point'
  const names = (Object.keys(LOOK) as (keyof typeof LOOK)[]).filter(name =>
    name !== 'place' && (values[name] ?? '').trim() !== LOOK[name] && (isAtPoint || !ONLY_AT_POINT.includes(name)) && (way === 'words' || !ONLY_FOR_WORDS.includes(name)) && (name !== 'plane' || mode === '3d'))
  return Object.fromEntries(names.map(name => {
    if ((LOOK_NUMBERS as readonly string[]).includes(name)) return [name, valueOf(name)]
    return [name, values[name] === 'True' || /^[\d.]+$/.test(values[name]) ? values[name] : pythonText(values[name])]
  }))
}

/** The values of the fields for a look, or null when one of them cannot show what the code says. */
function readLook(way: string, named: Readonly<Record<string, Argument>>, read: (code: string) => string): Record<string, string> | null {
  const values: Record<string, string> = {}
  for (const [name, { text, value }] of Object.entries(named)) {
    if (!(name in LOOK) || name === 'place' || (way !== 'words' && ONLY_FOR_WORDS.includes(name))) return null
    if ((LOOK_NUMBERS as readonly string[]).includes(name)) values[name] = read(text)
    else if (value === false || value === null) values[name] = ''
    else if (name === 'background' && typeof value === 'number' && value >= 0 && value <= 1) values[name] = String(value)
    else if (value === true && LOOK_SWITCHES.includes(name)) values[name] = 'True'
    else {
      const known: Partial<Record<string, readonly string[]>> = { side: FORM_SIDES, plane: PLANES, font: FONTS }
      if (typeof value !== 'string') return null
      const read = name === 'background' || name === 'border' ? parseColour(value) : known[name]?.includes(value) ? value : null
      if (read === null) return null
      values[name] = read
    }
  }
  return values
}

/** The form that writes this line, or null when only the code editor can change it. */
export function readForm(line: string, frame: FrameAxes = USUAL): Form | null {
  const call = readCall(line)
  if (!call) return null
  for (const builder of BUILDERS) {
    for (const [name, way] of Object.entries(WAYS[builder])) {
      if (way.call === call.name) return readInto(startForm(builder, '#000000', name), way, call, axisNames(frame).code)
    }
  }
  return null
}

function readInto(form: Form, way: Way, { positional, named }: Call, variables: readonly string[]): Form | null {
  const { color, ...rest } = Object.fromEntries(named)
  if (color && typeof color.value !== 'string') return null
  if (form.builder !== 'surface' && !color && way.noColor === null) return null
  // `x_min=0` stands for a field of the form, so the form would write it twice
  if (!way.isText && Object.keys(rest).some(name => ![...(form.builder === 'vector' ? ['start'] : []), 'size', 'resolution', 'grid'].includes(name))) return null
  const values: Record<string, string> = { ...form.values }
  let isReadable = true
  const read = (code: string): string => {
    const text = textForForm(code, variables)
    isReadable &&= text !== null
    return text ?? ''
  }
  let matrix = form.matrix
  const given = [...positional]
  if (way.isText) {
    const look = readLook(form.way, rest, read)
    if (!look) return null
    Object.assign(values, LOOK, look)
  }

  if (form.builder === 'matrix') {
    const rows = given.length > 0 && partsOf(given.shift()!)?.map(text => partsOf({ text, value: undefined })?.map(read))
    if (!rows || rows.length === 0 || rows.some(row => !row || row.length !== rows[0]?.length)) return null
    matrix = rows as string[][]
  }
  if (form.builder === 'text') {
    const text = given.shift()?.value
    if (typeof text !== 'string') return null
    values[way.fields(axesOf(USUAL))[0].name] = text
  }
  const corner = way.isText && given.length === 1 ? given[0].value : undefined
  if (typeof corner === 'string') {
    if (!(CORNERS as readonly string[]).includes(corner)) return null
    values.place = corner
  } else if (form.builder === 'vector' || way.isText) {
    const parts = given.length === 1 && partsOf(given[0])
    if (!parts || parts.length < 2 || parts.length > 3) return null
    LETTERS.forEach((name, index) => { values[name] = read(parts[index] ?? '0') })
    if (form.builder === 'vector') {
      STARTS.forEach(name => { values[name] = '0' })
      const from = rest.start && partsOf(rest.start)?.map(code => textForForm(code, variables))
      if (from?.length === parts.length && from.every(text => text !== null)) {
        from.forEach((text, index) => { values[STARTS[index]] = text })
        delete rest.start
      }
    }
  } else if (form.builder !== 'matrix') {
    const formulas: string[] = []
    while (typeof given[0]?.value === 'string') formulas.push(given.shift()!.value as string)
    const names = way.fields(axesOf(USUAL)).map(({ name }) => name)
    const isPath = form.way === 'path'
    if (isPath ? formulas.length < 2 || formulas.length > 3 : formulas.length !== 1) return null
    if (given.length !== 2 * way.ranges.length) return null
    formulas.forEach((code, index) => { values[names[index]] = read(code) })
    // A path of the plane lies at the height 0 of a 3D frame
    if (isPath && formulas.length === 2) values.z = '0'
    way.ranges.forEach(({ from, to }, index) => {
      values[from] = read(given[2 * index].text)
      values[to] = read(given[2 * index + 1].text)
    })
  } else if (given.length > 0) return null
  if (!isReadable) return null

  return {
    ...form, values, matrix,
    color: (color?.value as string | undefined) ?? null,
    rest: way.isText ? {} : Object.fromEntries(Object.entries(rest).map(([key, { text }]) => [key, text])),
  }
}
