import { anglesOf, usualRanges, type SystemName } from '../board/coordinates'
import type { Frame } from '../board/schema'
import { CODE_NAMES, GRAPH_ORDER, SHOWN_NAMES } from '../math/coordinates'
import { angleTicks, numberText } from '../math/ticks'

/** How forms and lists write the coordinates of a frame, and what a new form has in it. */

export type FrameAxes = Pick<Frame, 'mode' | 'coordinates'>

export interface AxisNames {
  /** As people write them. */
  shown: readonly string[]
  /** As the formulas of Python write them. */
  code: readonly string[]
  /** The coordinates that a graph goes over, and last the one that is its height. */
  order: readonly number[]
}

const STRAIGHT = ['x', 'y', 'z']

export function axisNames({ mode, coordinates }: FrameAxes): AxisNames {
  const size = mode === '3d' ? 3 : 2
  if (!coordinates) return { shown: STRAIGHT.slice(0, size), code: STRAIGHT.slice(0, size), order: [0, 1, 2].slice(0, size) }
  const { type } = coordinates
  return { shown: SHOWN_NAMES[type].slice(0, size), code: CODE_NAMES[type].slice(0, size), order: GRAPH_ORDER[type].slice(0, size) }
}

/** A coordinate in words. An angle that is a known part of a turn is written as one. */
export function coordinateText(coordinates: FrameAxes['coordinates'], axis: number, value: number): string {
  const part = Math.PI / 12
  const steps = Math.round(value / part)
  if (!coordinates || !anglesOf(coordinates).includes(axis) || Math.abs(value - steps * part) > 1e-9) return numberText(value)
  return angleTicks((steps - 0.5) * part, (steps + 0.5) * part, part, 'pi')[0].label.replace('-', '−')
}

type Values = Record<string, string>

const range = (letter: string, [from, to]: readonly [string, string]): Values => ({ [`${letter}Min`]: from, [`${letter}Max`]: to })
const [TURN, HALF] = [['0', '2π'], ['0', 'π']] as const

/** By the way of a form. The fields have the names of straight axes, in the order in which Python takes the numbers. */
const KNOWN: { readonly [S in Exclude<SystemName, 'own' | 'logarithmic'>]: { point: Values } & Record<string, Values> } = {
  polar: {
    point: { x: '2', y: 'π/4' },
    'function graph': { formula: '2cos(2θ)', ...range('x', TURN) },
    'curve path': { x: 't/4', y: 't', ...range('t', ['0', '4π']) },
    'curve equation': { formula: 'r = 2 + cos(3θ)', ...range('x', ['0', '5']), ...range('y', TURN) },
  },
  cylindrical: {
    point: { x: '2', y: 'π/4', z: '1' },
    'curve path': { x: '2', y: 't', z: 't/4', ...range('t', ['0', '4π']) },
    'surface height': { formula: 'cos(2r)', ...range('x', ['0', '5']), ...range('y', TURN) },
    'surface equation': { formula: 'r = 2 + sin(z)', ...range('x', ['0', '4']), ...range('y', TURN), ...range('z', ['-4', '4']) },
  },
  spherical: {
    point: { x: '3', y: 'π/4', z: 'π/4' },
    'curve path': { x: '3', y: '8t', z: 't', ...range('t', HALF) },
    'surface height': { formula: '3', ...range('x', TURN), ...range('y', HALF) },
    'surface equation': { formula: 'r = 2 + cos(3φ)', ...range('x', ['0', '4']), ...range('y', TURN), ...range('z', HALF) },
  },
}

const round = (value: number) => String(Number(value.toPrecision(3)))

/** What a new form has in it when the frame has these coordinates. `way` is such as `curve path`. */
export function startValues({ mode, coordinates }: FrameAxes, way: string): Values {
  if (!coordinates) return {}
  if (coordinates.type === 'logarithmic') {
    const isLog = { x: coordinates.x, y: coordinates.y }
    const ends = (letter: 'x' | 'y') => range(letter, isLog[letter] ? ['0.01', '100'] : ['-5', '5'])
    const powers = { x: isLog.x ? '2^t' : 't', y: isLog.y ? '2^t' : 't' }
    switch (way) {
      case 'function graph': return { formula: isLog.x ? isLog.y ? 'x²' : 'log(x)' : '2^x', ...ends('x') }
      case 'curve path': return { ...powers, ...range('t', ['-5', '5']) }
      case 'curve equation': return { formula: 'y = x² + 1', ...ends('x'), ...ends('y') }
      default: return { x: isLog.x ? '10' : '2', y: isLog.y ? '10' : '2' }
    }
  }
  if (coordinates.type !== 'own') return KNOWN[coordinates.type][way] ?? KNOWN[coordinates.type].point
  const names = SHOWN_NAMES.own
  const ranges = usualRanges(coordinates, mode)
  const middle = ranges.map(([low, high]) => round((low + high) / 2))
  const ends = Object.assign({}, ...ranges.map((one, axis) => range(STRAIGHT[axis], [round(one[0]), round(one[1])]))) as Values
  const at = Object.fromEntries(middle.map((value, axis) => [STRAIGHT[axis], value]))
  switch (way) {
    case 'function graph': case 'surface height': return { formula: middle.at(-1)!, ...ends }
    case 'curve path': return { ...at, y: 't', ...range('t', [round(ranges[1][0]), round(ranges[1][1])]) }
    case 'curve equation': case 'surface equation': return { formula: `${names[0]} = ${middle[0]}`, ...ends }
    default: return at
  }
}
