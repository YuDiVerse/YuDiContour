import type { Mode } from '../board/schema'
import { partsOf, pythonText, readCall, writeCall, type Call } from './call'
import { textForForm, toPython, toValue, type Formula } from './formula'

/**
 * The forms for people who do not write Python. Each one writes one ordinary line of code, and reads such
 * a line back, so that a form can also change what is there. The interface only shows the fields.
 */

export const BUILDERS = ['vector', 'function', 'curve', 'surface', 'matrix'] as const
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
  kind: 'number' | 'formula'
  /** For a formula. */
  variables?: readonly string[]
  /** The name that may stand on the left of a formula. */
  result?: string
}

/** The two ends of a range, which the form shows in one row. */
export interface Range {
  variable: string
  from: string
  to: string
}

interface Way {
  label: string
  /** The function of Python. */
  call: string
  fields(mode: Mode): readonly Field[]
  ranges: readonly Range[]
  /** What the fields have in a new form. */
  start: Readonly<Record<string, string>>
  /** Null when there is always a colour. Otherwise what the picture has without one. */
  noColor: string | null
}

const range = (variable: string): Range => ({ variable, from: `${variable}Min`, to: `${variable}Max` })
const [T, X, Y, Z] = ['t', 'x', 'y', 'z'].map(range)
const ends = (min: string, max: string, ...ranges: Range[]) => Object.fromEntries(ranges.flatMap(({ from, to }) => [[from, min], [to, max]]))
const number = (name: string, label = name): Field => ({ name, label, kind: 'number' })
const formula = (name: string, label: string, variables: string[], result?: string): Field => ({ name, label, kind: 'formula', variables, result })

export const WAYS: { readonly [B in BuilderName]: Readonly<Record<string, Way>> } = {
  vector: {
    vector: {
      label: 'Vector', call: 'draw', ranges: [], noColor: null,
      fields: mode => (mode === '3d' ? [number('x'), number('y'), number('z')] : [number('x'), number('y')]),
      start: { x: '2', y: '1', z: '1' },
    },
  },
  function: {
    graph: {
      label: 'Function', call: 'plot', ranges: [X], noColor: null,
      fields: () => [formula('formula', 'y =', ['x'], 'y')],
      start: { formula: 'sin(x)', ...ends('-5', '5', X) },
    },
  },
  curve: {
    path: {
      label: 'Path', call: 'plot_parametric', ranges: [T], noColor: null,
      fields: mode => [formula('x', 'x =', ['t'], 'x'), formula('y', 'y =', ['t'], 'y'), ...(mode === '3d' ? [formula('z', 'z =', ['t'], 'z')] : [])],
      start: { x: '2cos(t)', y: '2sin(t)', z: 't/3', tMin: '0', tMax: '2π' },
    },
    equation: {
      label: 'Equation', call: 'plot_implicit', ranges: [X, Y], noColor: null,
      fields: () => [formula('formula', 'Equation', ['x', 'y'])],
      start: { formula: 'x² + y² = 4', ...ends('-5', '5', X, Y) },
    },
  },
  surface: {
    height: {
      label: 'Height', call: 'plot_surface', ranges: [X, Y], noColor: 'By height',
      fields: () => [formula('formula', 'z =', ['x', 'y'], 'z')],
      start: { formula: 'sin(x)·cos(y)', ...ends('-5', '5', X, Y) },
    },
    equation: {
      label: 'Equation', call: 'plot_implicit_3d', ranges: [X, Y, Z], noColor: 'By height',
      fields: () => [formula('formula', 'Equation', ['x', 'y', 'z'])],
      start: { formula: 'x² + y² + z² = 9', ...ends('-4', '4', X, Y, Z) },
    },
  },
  matrix: {
    area: {
      label: 'Area', call: 'fill_determinant', ranges: [], noColor: null,
      fields: () => [], start: {},
    },
    numbers: {
      label: 'Numbers', call: 'draw_matrix', ranges: [], noColor: 'Colour of text',
      fields: mode => (mode === '3d' ? [number('x'), number('y'), number('z')] : [number('x'), number('y')]),
      start: { x: '1', y: '3', z: '0' },
    },
  },
}

export const wayOf = ({ builder, way }: Pick<Form, 'builder' | 'way'>): Way => WAYS[builder][way]

/** The frames that can show it. Python says the same when code tries something else. */
export function modesFor({ builder, way }: Pick<Form, 'builder' | 'way'>): readonly Mode[] {
  if (builder === 'surface') return ['3d']
  return builder === 'function' || (builder === 'curve' && way === 'equation') ? ['2d'] : ['2d', '3d']
}

const identity = (size: number) => Array.from({ length: size }, (_, row) => Array.from({ length: size }, (_, column) => (row === column ? '1' : '0')))

export function startForm(builder: BuilderName, color: string, way = Object.keys(WAYS[builder])[0]): Form {
  const { start, noColor } = WAYS[builder][way]
  return { builder, way, values: start, matrix: [['2', '1'], ['0', '1']], color: noColor === null ? color : null, rest: {} }
}

/** The same form with another way. What both have stays. */
export function changeWay(form: Form, way: string, color: string): Form {
  const next = startForm(form.builder, form.color ?? color, way)
  return { ...next, matrix: way === 'area' ? squareOf(form.matrix) : form.matrix, values: { ...next.values, ...sharedValues(form, way) } }
}

/** Ranges mean the same in both ways of a surface. Formulas do not. */
function sharedValues({ builder, values }: Form, way: string) {
  const names = WAYS[builder][way].ranges.flatMap(({ from, to }) => [from, to])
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

export function writeForm(form: Form, mode: Mode, sliders: readonly string[]): Written {
  const way = wayOf(form)
  const problems: Record<string, string> = {}
  const unknown = new Set<string>()
  const read = (name: string, { code, unknown: names, problem }: Formula) => {
    if (problem) problems[name] = problem
    else if (names.length > 0) problems[name] = `${names.join(' and ')} ${names.length > 1 ? 'have' : 'has'} no value yet.`
    names.forEach(one => unknown.add(one))
    return code
  }
  const valueOf = (name: string) => read(name, toValue(form.values[name] ?? '', sliders))

  const fields = way.fields(mode)
  const codes = fields.map(({ name, kind, variables = [], result }) => (kind === 'number'
    ? valueOf(name)
    : pythonText(read(name, toPython(form.values[name] ?? '', { variables, sliders, result })))))
  const limits = way.ranges.flatMap(({ variable, from, to }) => {
    const [low, high] = [valueOf(from), valueOf(to)]
    if (!problems[from] && !problems[to] && Number(low) >= Number(high)) problems[to] = `The end of ${variable} must be larger than its start.`
    return [low, high]
  })

  let positional = [...codes, ...limits]
  if (form.builder === 'vector') positional = [`[${codes.join(', ')}]`]
  if (form.builder === 'matrix') {
    const rows = form.matrix.map((row, index) => `[${row.map((value, column) => read(`${index},${column}`, toValue(value, sliders))).join(', ')}]`)
    positional = [`[${rows.join(', ')}]`, ...(codes.length > 0 ? [`[${codes.join(', ')}]`] : [])]
  }
  const line = writeCall(way.call, positional, { color: form.color === null ? undefined : pythonText(form.color), ...form.rest })
  return { line: Object.keys(problems).length > 0 ? null : line, problems, unknown: [...unknown] }
}

/** The form that writes this line, or null when only the code editor can change it. */
export function readForm(line: string): Form | null {
  const call = readCall(line)
  if (!call) return null
  for (const builder of BUILDERS) {
    for (const [name, way] of Object.entries(WAYS[builder])) {
      if (way.call === call.name) return readInto(startForm(builder, '#000000', name), way, call)
    }
  }
  return null
}

function readInto(form: Form, way: Way, { positional, named }: Call): Form | null {
  const { color, ...rest } = Object.fromEntries(named)
  if (color && typeof color.value !== 'string') return null
  if (form.builder !== 'surface' && !color && way.noColor === null) return null
  // `x_min=0` stands for a field of the form, so the form would write it twice
  if (Object.keys(rest).some(name => !['size', 'resolution', 'grid'].includes(name))) return null
  const values: Record<string, string> = { ...form.values }
  let isReadable = true
  const read = (code: string): string => {
    const text = textForForm(code)
    isReadable &&= text !== null
    return text ?? ''
  }
  let matrix = form.matrix
  const given = [...positional]

  if (form.builder === 'matrix') {
    const rows = given.length > 0 && partsOf(given.shift()!)?.map(text => partsOf({ text, value: undefined })?.map(read))
    if (!rows || rows.length === 0 || rows.some(row => !row || row.length !== rows[0]?.length)) return null
    matrix = rows as string[][]
  }
  if (form.builder === 'vector' || form.way === 'numbers') {
    const parts = given.length === 1 && partsOf(given[0])
    if (!parts || parts.length < 2 || parts.length > 3) return null
    ;['x', 'y', 'z'].forEach((name, index) => { values[name] = read(parts[index] ?? '0') })
  } else if (form.builder !== 'matrix') {
    const formulas: string[] = []
    while (typeof given[0]?.value === 'string') formulas.push(given.shift()!.value as string)
    const names = way.fields('3d').map(({ name }) => name)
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
    rest: Object.fromEntries(Object.entries(rest).map(([key, { text }]) => [key, text])),
  }
}
