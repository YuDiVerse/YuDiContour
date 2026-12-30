import { withRanges, type Range } from '../board/place'
import { LIMITS } from '../board/limits'
import { frameSchema, type Frame } from '../board/schema'
import { pythonText } from '../code/call'
import type { Column, Table } from './table'

/** The first picture of a table: code that fits its columns, and a frame that shows all of it. The user goes on from there. */

export interface Start { code: string; x: Range; y: Range }

/** As many as `scatter` has signs for. */
const MOST_GROUPS = 6
const MOST_BARS = 12
const BINS = 20
/** What stays free on each side, as a part of the range. */
const MARGIN = 0.14

/** Null when the column has no numbers. */
function rangeOf(values: Float64Array): Range | null {
  let [least, most] = [Infinity, -Infinity]
  for (const value of values) {
    if (value < least) least = value
    if (value > most) most = value
  }
  return least > most ? null : least === most ? [least - 0.5, most + 0.5] : [least, most]
}

/** Only says which row it is, so a picture of it says nothing. */
const isCounter = (values: Float64Array) => values.length > 2 && (values[0] === 0 || values[0] === 1) && values.every((value, index) => value === values[0] + index)

/** How often each text is there, without the missing ones. The most common ones come first. */
function countsOf({ names, codes }: Extract<Column, { kind: 'text' }>): number[] {
  const counts = new Float64Array(names.length)
  for (const code of codes) counts[code]++
  return [...counts].filter((_, code) => names[code] !== '').sort((a, b) => b - a)
}

function mostInBin(values: Float64Array, [least, most]: Range): number {
  const counts = new Float64Array(BINS)
  for (const value of values) if (!Number.isNaN(value)) counts[Math.min(BINS - 1, Math.floor((BINS * (value - least)) / (most - least)))]++
  return Math.max(...counts)
}

export function starterFor(name: string, { rows, columns }: Table): Start {
  const code = (...lines: string[]) => [`data = dataset(${pythonText(name)})`, ...lines].join('\n')
  const part = (column: Column) => `data[${pythonText(column.name)}]`
  const numbers = columns.flatMap(column => {
    const range = column.kind === 'number' ? rangeOf(column.values) : null
    return column.kind === 'number' && range && canShow(range) ? [{ column, range, isCounter: isCounter(column.values) }] : []
  })
  // With only two columns, a counter can be the time
  const useful = numbers.length > 2 ? numbers.filter(one => !one.isCounter) : numbers
  const texts = columns.flatMap(column => (column.kind === 'text' ? [{ column, counts: countsOf(column) }] : []))
  if (useful.length >= 2) {
    const [x, y] = useful
    const group = texts.find(({ counts }) => counts.length > 1 && counts.length <= MOST_GROUPS && counts.length < rows)
    return {
      code: code(`scatter(${part(x.column)}, ${part(y.column)}${group ? `, group=${part(group.column)}` : ''})`, `name_axes(${pythonText(x.column.name)}, ${pythonText(y.column.name)})`),
      x: x.range, y: y.range,
    }
  }
  if (useful.length === 1) {
    const [{ column, range }] = useful
    return {
      code: code(`histogram(${part(column)}, bins=${BINS})`, `name_axes(${pythonText(column.name)}, 'rows')`),
      x: range, y: [0, mostInBin(column.values as Float64Array, range)],
    }
  }
  const bars = texts.find(({ counts }) => counts.length > 0)
  if (!bars) return { code: code('print(data)'), x: [-5, 5], y: [-5, 5] }
  const { column, counts } = bars
  return {
    code: code(
      `texts = ${part(column)}`, "names, counts = np.unique(texts[texts != ''], return_counts=True)", `order = np.argsort(-counts)[:${MOST_BARS}]`,
      'bar_chart(counts[order], labels=list(names[order]))', `name_axes(${pythonText(column.name)}, 'rows')`,
    ),
    x: [0.4, Math.min(counts.length, MOST_BARS) + 0.6], y: [0, counts[0]],
  }
}

const wider = ([least, most]: Range): Range => [least - MARGIN * (most - least), most + MARGIN * (most - least)]

/** Whether a frame can show this. The time in milliseconds is too large for it, and some differences are too small. */
const canShow = (range: Range) => {
  const largest = Math.max(...wider(range).map(Math.abs))
  return largest <= LIMITS.coordinate && range[1] - range[0] >= Math.max(1e-9, 1e-12 * largest)
}

/** The frame with this code, which shows all of its picture. When that is not possible at this size, it shows its usual part of the plane. */
export function frameWithStart(frame: Frame, name: string, { code, x, y }: Start): Frame {
  const plain = { ...frame, name, code }
  const fitting = withRanges(plain, wider(x), wider(y))
  return frameSchema.safeParse(fitting).success ? fitting : plain
}
